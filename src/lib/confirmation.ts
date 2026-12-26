import type { Db } from "./db/client"
import { createEmailToken, deleteEmailToken } from "./email-tokens"
import {
  confirmationMessage,
  type MailSettings,
  mailSettings,
  sendMail,
} from "./mail"
import { allowMail } from "./rate-limit"
import type { Reader } from "./readers"

export type Sent = "sent" | "off" | "limited" | "failed"

// A mail error names the address in its message and in the server's reply,
// so only its codes are logged, never the error itself.
function codes(error: unknown): string {
  if (!(error instanceof Error)) return "unknown"
  const { code, originalCode, responseCode, command } = error as Error & {
    code?: unknown
    originalCode?: unknown
    responseCode?: unknown
    command?: unknown
  }
  const parts = Object.entries({ code, originalCode, responseCode, command })
    .filter(
      ([, value]) => typeof value === "string" || typeof value === "number"
    )
    .map(([key, value]) => `${key}=${value}`)
  return parts.join(" ") || "unknown"
}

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
      `Could not send a confirmation email for reader ${reader.id}: ${codes(error)}`
    )
    return "failed"
  }
  return "sent"
}
