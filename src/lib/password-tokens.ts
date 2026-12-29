import { and, eq, gt, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import {
  apiKeys,
  emailTokens,
  passwordTokens,
  readers,
  sessions,
} from "./db/schema"
import type { Reader } from "./readers"
import { digest, newToken, usable } from "./tokens"

export const PASSWORD_LINK_MINUTES = 60

// A reader has one reset link at a time. The table holds one row per reader,
// so a new link replaces the one before, also when two are made at once.
export async function createPasswordToken(
  db: Db,
  readerId: number,
  now = new Date()
): Promise<string> {
  const token = newToken()
  const tokenHash = digest(token)
  const expiresAt = new Date(now.getTime() + PASSWORD_LINK_MINUTES * 60_000)
  await db
    .insert(passwordTokens)
    .values({ readerId, tokenHash, expiresAt })
    .onConflictDoUpdate({
      target: passwordTokens.readerId,
      set: { tokenHash, expiresAt, createdAt: sql`now()` },
    })
  return token
}

// Withdraws a link whose message never left.
export async function deletePasswordToken(
  db: Db,
  token: string
): Promise<void> {
  if (!usable(token)) return
  await db
    .delete(passwordTokens)
    .where(eq(passwordTokens.tokenHash, digest(token)))
}

// Looks a link up without using it, so a page can be shown for it.
export async function findPasswordToken(
  db: Db,
  token: string,
  now = new Date()
): Promise<Reader | null> {
  if (!usable(token)) return null
  const [reader] = await db
    .select({ id: readers.id, name: readers.name })
    .from(passwordTokens)
    .innerJoin(readers, eq(readers.id, passwordTokens.readerId))
    .where(
      and(
        eq(passwordTokens.tokenHash, digest(token)),
        gt(passwordTokens.expiresAt, now)
      )
    )
  return reader ?? null
}

// The one way a link changes a password. Only the request that removed the
// link's row goes on, so a link pressed twice at once is used once. Whatever
// was started with the old password or sent before goes too: the sessions, the
// API keys and a pending address link. That address link is locked before anything else,
// the order confirmEmail and updatePassword lock in, so a reset that meets
// either of them waits for it and neither stops the other.
export async function resetPassword(
  db: Db,
  token: string,
  passwordHash: string,
  now = new Date()
): Promise<Reader | null> {
  if (!usable(token)) return null
  const live = and(
    eq(passwordTokens.tokenHash, digest(token)),
    gt(passwordTokens.expiresAt, now)
  )
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ readerId: passwordTokens.readerId })
      .from(passwordTokens)
      .where(live)
    if (!found) return null
    await tx
      .select({ id: emailTokens.id })
      .from(emailTokens)
      .where(eq(emailTokens.readerId, found.readerId))
      .orderBy(emailTokens.id)
      .for("update")
    const [link] = await tx
      .delete(passwordTokens)
      .where(live)
      .returning({ readerId: passwordTokens.readerId })
    if (!link) return null
    const [reader] = await tx
      .update(readers)
      .set({ passwordHash })
      .where(eq(readers.id, link.readerId))
      .returning({ id: readers.id, name: readers.name })
    await tx.delete(emailTokens).where(eq(emailTokens.readerId, link.readerId))
    await tx.delete(sessions).where(eq(sessions.readerId, link.readerId))
    await tx.delete(apiKeys).where(eq(apiKeys.readerId, link.readerId))
    return reader
  })
}
