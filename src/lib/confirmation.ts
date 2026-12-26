import type { Db } from "./db/client"
import { createEmailToken } from "./email-tokens"
import {
  confirmationMessage,
  type MailSettings,
  mailSettings,
  sendMail,
} from "./mail"
import { allowMail } from "./rate-limit"
import type { Reader } from "./readers"

export type Sent = "sent" | "off" | "limited" | "failed"

// The one way a confirmation link leaves the site: for sign-up, for the email
// step at sign-in and for a change of address. Nothing is stored or sent when
// mail is off or a limit is reached.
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
    // The address stays out of the log.
    console.error(
      `Could not send a confirmation email for reader ${reader.id}:`,
      error
    )
    return "failed"
  }
  return "sent"
}
