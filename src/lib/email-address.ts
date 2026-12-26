// No imports: the operator commands load this file too.

export const MAX_EMAIL_LENGTH = 254

export const EMAIL_RULE = "Enter an email address, such as ada@example.com."

// Shape only: one local part, one @, a domain with a dot. Nothing that could
// start a second address or a mail header gets through.
const SHAPE =
  /^[^\s@,;<>"\u0000-\u001f\u007f]+@[^\s@,;<>"\u0000-\u001f\u007f]+\.[^\s@,;<>"\u0000-\u001f\u007f]+$/

export function parseEmailAddress(value: unknown): string | null {
  if (typeof value !== "string") return null
  const address = value.trim()
  if (address.length > MAX_EMAIL_LENGTH || !SHAPE.test(address)) return null
  return address
}
