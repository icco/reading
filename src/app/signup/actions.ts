"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { currentReader } from "@/lib/auth"
import { sendConfirmation } from "@/lib/confirmation"
import { getDb } from "@/lib/db/client"
import { releaseStaleName } from "@/lib/email-tokens"
import { mailSettings } from "@/lib/mail"
import { hashPassword } from "@/lib/password"
import { clientAddress, signUpLimiter } from "@/lib/rate-limit"
import {
  createReader,
  deleteReader,
  findReaderByName,
  readerPath,
} from "@/lib/readers"
import { parseEmailField, parseSignUp } from "@/lib/validation"

const TAKEN = "That name is taken."
const CLOSED = "Sign-up is closed for now."
const NOT_SENT = {
  off: CLOSED,
  // Said the same whichever limit it was: the address, or the whole site.
  limited: "Too many messages were sent. Try again in an hour.",
  failed: "The confirmation email could not be sent. Try again later.",
}

// Nobody is signed in by this, nor by the link: the reader signs in with their
// password once the address is confirmed. The answer is the same whether or
// not the address has an account.
export async function signUp(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const current = await currentReader()
  if (current) redirect(readerPath(current.name))
  const parsed = parseSignUp(form)
  if (!parsed.ok) return { error: parsed.error }
  const email = parseEmailField(form)
  if (!email.ok) return { error: email.error }
  const settings = mailSettings()
  if (!settings) return { error: CLOSED }
  // Counted before the name lookup and the slow hash, and never forgiven.
  const address = clientAddress((await headers()).get("x-forwarded-for"))
  if (!signUpLimiter.attempt(address)) {
    return {
      error: "Too many sign-ups from this address. Try again in an hour.",
    }
  }
  const db = getDb()
  const { name, password } = parsed.value
  await releaseStaleName(db, name)
  if (await findReaderByName(db, name)) return { error: TAKEN }
  // Two sign-ups for one name can both get this far; the database picks one.
  const reader = await createReader(db, name, await hashPassword(password))
  if (!reader) return { error: TAKEN }
  const sent = await sendConfirmation(db, reader, email.value, settings)
  if (sent !== "sent") {
    // Undone, so the name is free for another try.
    await deleteReader(db, reader.id)
    return { error: NOT_SENT[sent] }
  }
  redirect("/signup/sent")
}
