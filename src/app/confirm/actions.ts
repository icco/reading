"use server"

import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { startSession } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { confirmEmail } from "@/lib/email-tokens"
import { readerPath } from "@/lib/readers"

const ANSWERS = {
  invalid: "This link no longer works. Sign in to get a new one.",
  taken:
    "This address already belongs to another account. Sign in to that one instead.",
}

// Whoever holds the link holds the mailbox, so this needs no signed-in reader.
export async function confirm(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const token = form.get("token")
  if (typeof token !== "string") return { error: ANSWERS.invalid }
  const confirmed = await confirmEmail(getDb(), token)
  if (!confirmed.ok) return { error: ANSWERS[confirmed.reason] }
  await startSession(confirmed.reader.id)
  redirect(readerPath(confirmed.reader.name))
}
