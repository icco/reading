import { createHash, randomBytes } from "node:crypto"

const TOKEN_BYTES = 32
const MAX_TOKEN_LENGTH = 128

// What a mailed link carries. Only its digest is stored.
export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url")
}

export function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

// Postgres cannot hold a NUL, so no link has one.
export function usable(token: string): boolean {
  return (
    token.length > 0 &&
    token.length <= MAX_TOKEN_LENGTH &&
    !token.includes("\u0000")
  )
}
