"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { endSession, startSession } from "@/lib/auth"
import { sendConfirmation } from "@/lib/confirmation"
import { getDb } from "@/lib/db/client"
import { MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password"
import { clientAddress, loginLimiter } from "@/lib/rate-limit"
import {
  findReaderByName,
  findReaderEmail,
  type StoredReader,
} from "@/lib/readers"
import { parseEmailField, safeNext } from "@/lib/validation"

const MAX_NAME_LENGTH = 50
const NOT_SENT = {
  off: "Mail is not set up, so a link cannot be sent.",
  limited: "Too many messages were sent. Try again in an hour.",
  failed: "The email could not be sent. Try again later.",
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
}

// The name and password check both forms share. Every attempt counts against
// the name and the client's address, and a right password clears the count.
async function checkPassword(
  form: FormData
): Promise<{ reader: StoredReader } | { error: string }> {
  const name = text(form.get("name")).trim().slice(0, MAX_NAME_LENGTH)
  const password = text(form.get("password"))
  const address = clientAddress((await headers()).get("x-forwarded-for"))
  const key = `${address}|${name.toLowerCase()}`
  if (!loginLimiter.attempt(key)) {
    return { error: "Too many attempts. Try again in a few minutes." }
  }
  const reader = await findReaderByName(getDb(), name)
  const matches =
    reader !== null &&
    password.length <= MAX_PASSWORD_LENGTH &&
    (await verifyPassword(password, reader.passwordHash))
  if (!reader || !matches) {
    return { error: "That name and password do not match." }
  }
  loginLimiter.reset(key)
  return { reader }
}

export async function signIn(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const checked = await checkPassword(form)
  if ("error" in checked) return checked
  const { reader } = checked
  // Without a confirmed address there is no signing in, only the email step.
  if (!(await findReaderEmail(getDb(), reader.id))) {
    redirect(`/login/email?name=${encodeURIComponent(reader.name)}`)
  }
  await startSession(reader.id)
  redirect(safeNext(form.get("next")))
}

// The email step: for a reader who lost the message, mistyped their address,
// or signed up before addresses. The password is checked again here.
export async function sendLink(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const checked = await checkPassword(form)
  if ("error" in checked) return checked
  const { reader } = checked
  const db = getDb()
  if (await findReaderEmail(db, reader.id)) {
    return { error: "This account's email is already confirmed. Sign in." }
  }
  const email = parseEmailField(form)
  if (!email.ok) return { error: email.error }
  const sent = await sendConfirmation(db, reader, email.value)
  if (sent !== "sent") return { error: NOT_SENT[sent] }
  return { message: "Check your email for the link. It works for 24 hours." }
}

export async function signOut(): Promise<void> {
  await endSession()
  redirect("/")
}
