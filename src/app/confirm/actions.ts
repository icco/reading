"use server"

import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { currentReader, startSession } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { confirmEmail } from "@/lib/email-tokens"
import { readerPath } from "@/lib/readers"

const ANSWERS = {
  invalid: "This link no longer works. Sign in to get a new one.",
  taken:
    "This address already belongs to another account. Sign in to that one instead.",
}

// Whoever holds the link holds the mailbox, so this needs no signed-in reader.
// The link alone opens only an account with nothing in it. A mistyped address
// sends it to a stranger, who must not get into a log: that takes the password.
export async function confirm(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const token = form.get("token")
  if (typeof token !== "string") return { error: ANSWERS.invalid }
  const confirmed = await confirmEmail(getDb(), token)
  if (!confirmed.ok) return { error: ANSWERS[confirmed.reason] }
  const { reader, hasWorks } = confirmed
  if (!hasWorks) {
    await startSession(reader.id)
    redirect(readerPath(reader.name))
  }
  const current = await currentReader()
  redirect(current?.id === reader.id ? "/account" : "/login?confirmed=1")
}
