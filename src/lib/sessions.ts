import { createHash, randomBytes } from "node:crypto"

import { and, eq, gt, isNotNull, lte, ne } from "drizzle-orm"

import type { Db } from "./db/client"
import { readers, sessions } from "./db/schema"
import type { Reader } from "./readers"

export const SESSION_DAYS = 90

const TOKEN_BYTES = 32
const MAX_TOKEN_LENGTH = 128

function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

export async function createSession(
  db: Db,
  readerId: number,
  now = new Date()
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(TOKEN_BYTES).toString("base64url")
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000)
  await db.delete(sessions).where(lte(sessions.expiresAt, now))
  await db
    .insert(sessions)
    .values({ tokenHash: digest(token), readerId, expiresAt })
  return { token, expiresAt }
}

// A session counts only while its reader has a confirmed address.
export async function readerForToken(
  db: Db,
  token: string,
  now = new Date()
): Promise<Reader | null> {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null
  const [reader] = await db
    .select({ id: readers.id, name: readers.name })
    .from(sessions)
    .innerJoin(readers, eq(readers.id, sessions.readerId))
    .where(
      and(
        eq(sessions.tokenHash, digest(token)),
        gt(sessions.expiresAt, now),
        isNotNull(readers.email)
      )
    )
  return reader ?? null
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, digest(token)))
}

export async function deleteOtherSessions(
  db: Db,
  readerId: number,
  keepToken: string
): Promise<void> {
  await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.readerId, readerId),
        ne(sessions.tokenHash, digest(keepToken))
      )
    )
}
