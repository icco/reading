"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { createApiKey, deleteApiKey } from "@/lib/api-keys"
import { endSession, requireReader, sessionToken } from "@/lib/auth"
import { sendConfirmation } from "@/lib/confirmation"
import { getDb } from "@/lib/db/client"
import {
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  verifyPassword,
} from "@/lib/password"
import { loginLimiter } from "@/lib/rate-limit"
import {
  deleteReader,
  findReaderByName,
  findReaderEmail,
  type Reader,
  setPublic,
  updatePassword,
} from "@/lib/readers"
import { deleteOtherSessions } from "@/lib/sessions"
import { parseApiKey, parseEmailField, parseId } from "@/lib/validation"

const NOT_SENT = {
  off: "Mail is not set up, so a link cannot be sent.",
  limited: "Too many messages were sent. Try again in an hour.",
  failed: "The email could not be sent. Try again later.",
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
}

// What is wrong with the password the reader typed to go on, or null.
async function checkPassword(
  reader: Reader,
  password: string
): Promise<string | null> {
  const key = `password|${reader.id}`
  if (!loginLimiter.attempt(key)) {
    return "Too many attempts. Try again in a few minutes."
  }
  const stored = await findReaderByName(getDb(), reader.name)
  const matches =
    stored !== null &&
    password.length <= MAX_PASSWORD_LENGTH &&
    (await verifyPassword(password, stored.passwordHash))
  if (!matches) return "Your current password is wrong."
  loginLimiter.reset(key)
  return null
}

export async function changePassword(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader("/account")
  const current = text(form.get("current"))
  const next = text(form.get("password"))
  if (next.length < MIN_PASSWORD_LENGTH) {
    return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` }
  }
  if (next.length > MAX_PASSWORD_LENGTH) {
    return { error: `Use at most ${MAX_PASSWORD_LENGTH} characters.` }
  }
  const refused = await checkPassword(reader, current)
  if (refused) return { error: refused }
  const db = getDb()
  await updatePassword(db, reader.id, await hashPassword(next))
  const token = await sessionToken()
  if (token) await deleteOtherSessions(db, reader.id, token)
  return { message: "Password changed." }
}

// The address changes only when the link sent to the new one is confirmed.
// The answer is the same whether or not another account has the address.
export async function changeEmail(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader("/account")
  const email = parseEmailField(form)
  if (!email.ok) return { error: email.error }
  const password = text(form.get("password"))
  const refused = await checkPassword(reader, password)
  if (refused) return { error: refused }
  const db = getDb()
  const current = await findReaderEmail(db, reader.id)
  if (current?.toLowerCase() === email.value.toLowerCase()) {
    return { error: "That is already your address." }
  }
  const sent = await sendConfirmation(db, reader, email.value)
  if (sent !== "sent") return { error: NOT_SENT[sent] }
  return {
    message:
      "Check your new address for the link. Your address changes when you confirm it.",
  }
}

export async function setVisibility(form: FormData): Promise<void> {
  const reader = await requireReader("/account")
  const choice = form.get("public")
  if (choice !== "true" && choice !== "false") return
  await setPublic(getDb(), reader.id, choice === "true")
  revalidatePath("/", "layout")
}

export interface ApiKeyFormState {
  error?: string
  // What was typed, for a form that was refused.
  name?: string
  access?: string
  key?: string
}

export async function addApiKey(
  _state: ApiKeyFormState,
  form: FormData
): Promise<ApiKeyFormState> {
  const reader = await requireReader("/account")
  const typed = {
    name: text(form.get("name")),
    access: text(form.get("access")),
  }
  const input = parseApiKey(form)
  if (!input.ok) return { error: input.error, ...typed }
  // A key outlives the session that made it, so a session is not enough.
  const refused = await checkPassword(reader, text(form.get("password")))
  if (refused) return { error: refused, ...typed }
  const key = await createApiKey(getDb(), reader.id, input.value)
  revalidatePath("/account")
  return { key }
}

export async function revokeApiKey(form: FormData): Promise<void> {
  const reader = await requireReader("/account")
  const id = parseId(form.get("keyId"))
  if (id !== null) await deleteApiKey(getDb(), reader.id, id)
  revalidatePath("/account")
}

export async function deleteAccount(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader("/account")
  const password = text(form.get("password"))
  const refused = await checkPassword(reader, password)
  if (refused) return { error: refused }
  const db = getDb()
  // Their entries and every session go with the reader.
  await deleteReader(db, reader.id)
  await endSession()
  revalidatePath("/", "layout")
  redirect("/")
}
