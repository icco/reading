"use server"

import { headers } from "next/headers"
import { after } from "next/server"

import type { FormState } from "@/components/ActionForm"
import { getDb } from "@/lib/db/client"
import { errorCodes, mailSettings } from "@/lib/mail"
import { sendPasswordReset } from "@/lib/password-reset"
import { clientAddress, resetLimiter } from "@/lib/rate-limit"
import { parseEmailField } from "@/lib/validation"

const ANSWER =
  "If that address belongs to an account, we sent a link to it. It works for one hour."

// Everything that depends on the address runs once the answer has gone: the
// lookup, the mail limits, the link and the sending. So neither the answer
// nor the time it takes says whether the address has an account.
export async function requestReset(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const settings = mailSettings()
  if (!settings) return { error: "Password reset is not available for now." }
  const email = parseEmailField(form)
  if (!email.ok) return { error: email.error }
  // Counted whatever address was typed, and never forgiven.
  const address = clientAddress((await headers()).get("x-forwarded-for"))
  if (!resetLimiter.attempt(address)) {
    return {
      error: "Too many requests from this address. Try again in an hour.",
    }
  }
  after(async () => {
    try {
      await sendPasswordReset(getDb(), email.value, settings)
    } catch (error) {
      console.error(`A password reset request failed: ${errorCodes(error)}`)
    }
  })
  return { message: ANSWER }
}
