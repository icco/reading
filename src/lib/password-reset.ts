import type { Db } from "./db/client"
import {
  errorCodes,
  type MailSettings,
  mailSettings,
  resetMessage,
  sendMail,
} from "./mail"
import { createPasswordToken, deletePasswordToken } from "./password-tokens"
import { allowMailFor, allowMailTo } from "./rate-limit"
import { findReaderByEmail } from "./readers"

export type ResetSent = "sent" | "none" | "off" | "limited" | "failed"

// The one way a reset link leaves the site. A request counts against the
// address typed and the site before the address is looked up, so the limits
// fill the same way whether or not it has an account. The message goes to
// the address stored on the account, never to the text that was typed.
export async function sendPasswordReset(
  db: Db,
  email: string,
  settings: MailSettings | null = mailSettings(),
  now = new Date()
): Promise<ResetSent> {
  if (!settings) return "off"
  if (!allowMailTo(email.trim(), now.getTime())) return "limited"
  const reader = await findReaderByEmail(db, email)
  if (!reader) return "none"
  if (!allowMailFor(reader.id, now.getTime())) return "limited"
  const token = await createPasswordToken(db, reader.id, now)
  try {
    await sendMail(settings, {
      to: reader.email,
      ...resetMessage(reader.name, token),
    })
  } catch (error) {
    await deletePasswordToken(db, token)
    console.error(
      `Could not send a password reset email for reader ${reader.id}: ${errorCodes(error)}`
    )
    return "failed"
  }
  return "sent"
}
