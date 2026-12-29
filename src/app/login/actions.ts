"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { endSession, startSession } from "@/lib/auth"
import { sendConfirmation } from "@/lib/confirmation"
import { getDb } from "@/lib/db/client"
import { MAX_EMAIL_LENGTH } from "@/lib/email-address"
import { verifyLogin } from "@/lib/password"
import { clientAddress, loginKey, loginLimiter } from "@/lib/rate-limit"
import { findLogin, findReaderByName, findReaderEmail } from "@/lib/readers"
import { parseEmailField, safeNext } from "@/lib/validation"

const MAX_NAME_LENGTH = 50
const LOCKED = "Too many attempts. Try again in a few minutes."
const NOT_SENT = {
  off: "Mail is not set up, so a link cannot be sent.",
  limited: "Too many messages were sent. Try again in an hour.",
  failed: "The email could not be sent. Try again later.",
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
}

async function client(): Promise<string> {
  return clientAddress((await headers()).get("x-forwarded-for"))
}

// Neither the answer nor its timing says whether the address has an account.
// Every attempt counts against the address typed and the client, and a right
// password clears the count.
export async function signIn(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const email = text(form.get("email")).trim().slice(0, MAX_EMAIL_LENGTH)
  const key = loginKey(await client(), "email", email)
  if (!loginLimiter.attempt(key)) return { error: LOCKED }
  const reader = await findLogin(getDb(), email)
  const matches = await verifyLogin(
    text(form.get("password")),
    reader?.passwordHash ?? null
  )
  if (!reader || !matches) {
    return { error: "That email and password do not match." }
  }
  loginLimiter.reset(key)
  await startSession(reader.id)
  redirect(safeNext(form.get("next")))
}

// The email step: for a reader who lost the message, mistyped their address,
// or signed up before addresses. None of them can be found by an address, so
// this form asks for the name.
export async function sendLink(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const name = text(form.get("name")).trim().slice(0, MAX_NAME_LENGTH)
  const key = loginKey(await client(), "name", name)
  if (!loginLimiter.attempt(key)) return { error: LOCKED }
  const db = getDb()
  const reader = await findReaderByName(db, name)
  const matches = await verifyLogin(
    text(form.get("password")),
    reader?.passwordHash ?? null
  )
  if (!reader || !matches) {
    return { error: "That name and password do not match." }
  }
  loginLimiter.reset(key)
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
