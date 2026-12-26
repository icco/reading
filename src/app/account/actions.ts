"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { endSession, requireReader, sessionToken } from "@/lib/auth"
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
  setPublic,
  updatePassword,
} from "@/lib/readers"
import { deleteOtherSessions } from "@/lib/sessions"

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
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
  const key = `password|${reader.id}`
  if (!loginLimiter.attempt(key)) {
    return { error: "Too many attempts. Try again in a few minutes." }
  }
  const db = getDb()
  const stored = await findReaderByName(db, reader.name)
  const matches =
    stored !== null &&
    current.length <= MAX_PASSWORD_LENGTH &&
    (await verifyPassword(current, stored.passwordHash))
  if (!matches) {
    return { error: "Your current password is wrong." }
  }
  loginLimiter.reset(key)
  await updatePassword(db, reader.id, await hashPassword(next))
  const token = await sessionToken()
  if (token) await deleteOtherSessions(db, reader.id, token)
  return { message: "Password changed." }
}

export async function setVisibility(form: FormData): Promise<void> {
  const reader = await requireReader("/account")
  const choice = form.get("public")
  if (choice !== "true" && choice !== "false") return
  await setPublic(getDb(), reader.id, choice === "true")
  revalidatePath("/", "layout")
}

export async function deleteAccount(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader("/account")
  const password = text(form.get("password"))
  const key = `password|${reader.id}`
  if (!loginLimiter.attempt(key)) {
    return { error: "Too many attempts. Try again in a few minutes." }
  }
  const db = getDb()
  const stored = await findReaderByName(db, reader.name)
  const matches =
    stored !== null &&
    password.length <= MAX_PASSWORD_LENGTH &&
    (await verifyPassword(password, stored.passwordHash))
  if (!matches) {
    return { error: "Your current password is wrong." }
  }
  loginLimiter.reset(key)
  // Their works, readings, notes and every session go with the reader.
  await deleteReader(db, reader.id)
  await endSession()
  revalidatePath("/", "layout")
  redirect("/")
}
