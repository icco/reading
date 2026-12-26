import type { Db } from "./db/client"
import { createEmailToken, deleteEmailToken } from "./email-tokens"
import {
  confirmationMessage,
  errorCodes,
  type MailSettings,
  mailSettings,
  sendMail,
} from "./mail"
import { allowMail } from "./rate-limit"
import type { Reader } from "./readers"

export type Sent = "sent" | "off" | "limited" | "failed"

// The one way a confirmation link leaves the site: for sign-up, for the email
// step at sign-in and for a change of address. Nothing is stored or sent when
// mail is off or a limit is reached, and nothing stays stored when the message
// could not be sent.
export async function sendConfirmation(
  db: Db,
  reader: Reader,
  email: string,
  settings: MailSettings | null = mailSettings(),
  now = new Date()
): Promise<Sent> {
  if (!settings) return "off"
  if (!allowMail(email, reader.id, now.getTime())) return "limited"
  const token = await createEmailToken(db, reader.id, email, now)
  try {
    await sendMail(settings, {
      to: email,
      ...confirmationMessage(reader.name, token),
    })
  } catch (error) {
    await deleteEmailToken(db, token)
    console.error(
      `Could not send a confirmation email for reader ${reader.id}: ${errorCodes(error)}`
    )
    return "failed"
  }
  return "sent"
}
