"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { currentReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { confirmEmail } from "@/lib/email-tokens"
import { forgiveLogin } from "@/lib/login"
import { clientAddress } from "@/lib/rate-limit"
import { findReaderEmail } from "@/lib/readers"

const ANSWERS = {
  invalid: "This link no longer works. Sign in to get a new one.",
  taken:
    "This address already belongs to another account. Sign in to that one instead.",
}

// Whoever holds the link holds the mailbox, so this needs no signed-in reader.
// It signs nobody in: a mistyped address sends the link to a stranger, and a
// session takes the password.
export async function confirm(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const token = form.get("token")
  if (typeof token !== "string") return { error: ANSWERS.invalid }
  const db = getDb()
  const confirmed = await confirmEmail(db, token)
  if (!confirmed.ok) return { error: ANSWERS[confirmed.reason] }
  const { reader } = confirmed
  const client = clientAddress((await headers()).get("x-forwarded-for"))
  const email = await findReaderEmail(db, reader.id)
  if (email) forgiveLogin(client, email)
  const current = await currentReader()
  redirect(current?.id === reader.id ? "/account" : "/login?confirmed=1")
}
