"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { endSession } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { hashPassword } from "@/lib/password"
import { findPasswordToken, resetPassword } from "@/lib/password-tokens"
import { clientAddress, loginKey, loginLimiter } from "@/lib/rate-limit"
import { findReaderEmail } from "@/lib/readers"
import { parseNewPassword } from "@/lib/validation"

const DEAD = "This link no longer works. Ask for a new one."

// Whoever holds the link holds the mailbox, so this needs no signed-in reader.
// It signs nobody in: a session takes the new password. A session this
// browser had ends too, also another reader's, so the sign-in page is next.
export async function choosePassword(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const token = form.get("token")
  if (typeof token !== "string") return { error: DEAD }
  const password = parseNewPassword(form)
  if (!password.ok) return { error: password.error }
  const db = getDb()
  // Looked up before the slow hash, so a made-up link costs nothing.
  if (!(await findPasswordToken(db, token))) return { error: DEAD }
  const reader = await resetPassword(
    db,
    token,
    await hashPassword(password.value)
  )
  if (!reader) return { error: DEAD }
  // Wrong guesses are the usual road here, so this client's count of them goes.
  const client = clientAddress((await headers()).get("x-forwarded-for"))
  const email = await findReaderEmail(db, reader.id)
  if (email) loginLimiter.reset(loginKey(client, "email", email))
  loginLimiter.reset(loginKey(client, "name", reader.name))
  await endSession()
  redirect("/login?reset=1")
}
