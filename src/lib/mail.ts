import nodemailer from "nodemailer"

import { site } from "./site"

export interface MailSettings {
  host: string
  port: number
  user?: string
  password?: string
  from: string
  requireTls: boolean
}

export interface Message {
  to: string
  subject: string
  text: string
}

const DEFAULT_PORT = 587
const IMPLICIT_TLS_PORT = 465

// Null when mail is not set up. The site runs without it, with sign-up closed.
export function mailSettings(
  env: Record<string, string | undefined> = process.env
): MailSettings | null {
  const host = env.SMTP_HOST?.trim()
  const from = env.EMAIL_FROM?.trim()
  if (!host || !from) return null
  return {
    host,
    port: Number(env.SMTP_PORT) || DEFAULT_PORT,
    user: env.SMTP_USER || undefined,
    password: env.SMTP_PASSWORD || undefined,
    from,
    // Only the exact word turns the upgrade off, for a local test server.
    requireTls: env.SMTP_REQUIRE_TLS !== "false",
  }
}

// The timeouts keep a form from waiting minutes on a mail server that is down.
export function transportOptions(settings: MailSettings) {
  return {
    host: settings.host,
    port: settings.port,
    secure: settings.port === IMPLICIT_TLS_PORT,
    requireTLS: settings.requireTls,
    ...(settings.user
      ? { auth: { user: settings.user, pass: settings.password ?? "" } }
      : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  }
}

// Rejects when the server did not take the message.
export async function sendMail(
  settings: MailSettings,
  message: Message
): Promise<void> {
  const transport = nodemailer.createTransport(transportOptions(settings))
  try {
    await transport.sendMail({
      from: settings.from,
      // An object, so the address is never read as a list of addresses.
      to: { name: "", address: message.to },
      subject: message.subject,
      text: message.text,
    })
  } finally {
    transport.close()
  }
}

// A mail error names the address in its message and in the server's reply,
// and a failed query holds its values, so only an error's codes are logged,
// never the error itself. A failed query keeps its code on what caused it.
export function errorCodes(error: unknown): string {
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
  return parts.join(" ") || errorCodes(error.cause)
}

export function confirmPath(token: string): string {
  return `/confirm?token=${encodeURIComponent(token)}`
}

// The link uses the site's own address, never one a request supplied.
export function confirmationMessage(
  name: string,
  token: string
): { subject: string; text: string } {
  return {
    subject: `Confirm your email for ${site.name}`,
    text: [
      `Hello ${name},`,
      "",
      `Confirm this address for your ${site.name} account by opening this link:`,
      "",
      `${site.url}${confirmPath(token)}`,
      "",
      "The link works for 24 hours. If you did not ask for this, ignore this message and nothing will happen.",
      "",
    ].join("\n"),
  }
}

export function resetPath(token: string): string {
  return `/reset?token=${encodeURIComponent(token)}`
}

export function resetMessage(
  name: string,
  token: string
): { subject: string; text: string } {
  return {
    subject: `Reset your password for ${site.name}`,
    text: [
      `Hello ${name},`,
      "",
      `Choose a new password for your ${site.name} account by opening this link:`,
      "",
      `${site.url}${resetPath(token)}`,
      "",
      "The link works for one hour. If you did not ask for this, ignore this message and your password stays as it is.",
      "",
    ].join("\n"),
  }
}
