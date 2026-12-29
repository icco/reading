"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { endSession, startSession } from "@/lib/auth"
import { sendConfirmation } from "@/lib/confirmation"
import { getDb } from "@/lib/db/client"
import { MAX_EMAIL_LENGTH } from "@/lib/email-address"
import { checkLogin } from "@/lib/login"
import { clientAddress } from "@/lib/rate-limit"
import { findReaderEmail } from "@/lib/readers"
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
export async function signIn(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const checked = await checkLogin(getDb(), {
    client: await client(),
    by: "email",
    typed: text(form.get("email")).trim().slice(0, MAX_EMAIL_LENGTH),
    password: text(form.get("password")),
  })
  if ("refused" in checked) {
    return {
      error:
        checked.refused === "limited"
          ? LOCKED
          : "That email and password do not match.",
    }
  }
  await startSession(checked.reader.id)
  redirect(safeNext(form.get("next")))
}

// The email step: for a reader who lost the message, mistyped their address,
// or signed up before addresses. None of them can be found by an address, so
// this form asks for the name.
export async function sendLink(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const db = getDb()
  const checked = await checkLogin(db, {
    client: await client(),
    by: "name",
    typed: text(form.get("name")).trim().slice(0, MAX_NAME_LENGTH),
    password: text(form.get("password")),
  })
  if ("refused" in checked) {
    return {
      error:
        checked.refused === "limited"
          ? LOCKED
          : "That name and password do not match.",
    }
  }
  const { reader } = checked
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
