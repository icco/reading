import { and, eq, exists, gt, isNull, notExists, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { emailTokens, entries, passwordTokens, readers } from "./db/schema"
import type { Reader } from "./readers"
import { digest, newToken, usable } from "./tokens"

export const EMAIL_LINK_HOURS = 24

const UNIQUE_VIOLATION = "23505"

export type Confirmed =
  { ok: true; reader: Reader } | { ok: false; reason: "invalid" | "taken" }

// Drizzle wraps the driver's error, so the code may sit on a cause.
function isUniqueViolation(error: unknown): boolean {
  for (let at = error; at instanceof Error; at = at.cause) {
    if ("code" in at && at.code === UNIQUE_VIOLATION) return true
  }
  return false
}

// A reader has one link at a time: making one removes their earlier ones.
export async function createEmailToken(
  db: Db,
  readerId: number,
  email: string,
  now = new Date()
): Promise<string> {
  const token = newToken()
  const expiresAt = new Date(now.getTime() + EMAIL_LINK_HOURS * 3_600_000)
  await db.transaction(async (tx) => {
    await tx.delete(emailTokens).where(eq(emailTokens.readerId, readerId))
    await tx
      .insert(emailTokens)
      .values({ readerId, email, tokenHash: digest(token), expiresAt })
  })
  return token
}

// Withdraws a link whose message never left. Kept, it would run out and let
// releaseStaleName remove an account that was never sent anything.
export async function deleteEmailToken(db: Db, token: string): Promise<void> {
  if (!usable(token)) return
  await db.delete(emailTokens).where(eq(emailTokens.tokenHash, digest(token)))
}

// Looks a link up without using it, so a page can be shown for it.
export async function findEmailToken(
  db: Db,
  token: string,
  now = new Date()
): Promise<{ readerId: number; name: string; email: string } | null> {
  if (!usable(token)) return null
  const [link] = await db
    .select({
      readerId: emailTokens.readerId,
      name: readers.name,
      email: emailTokens.email,
    })
    .from(emailTokens)
    .innerJoin(readers, eq(readers.id, emailTokens.readerId))
    .where(
      and(
        eq(emailTokens.tokenHash, digest(token)),
        gt(emailTokens.expiresAt, now)
      )
    )
  return link ?? null
}

// The one place an address becomes a reader's. The link's row is locked, so
// a link pressed twice at once is used once, and the database decides which
// of two accounts gets an address both confirm. A reset link goes too: it was
// mailed to the address before this one.
export async function confirmEmail(
  db: Db,
  token: string,
  now = new Date()
): Promise<Confirmed> {
  if (!usable(token)) return { ok: false, reason: "invalid" }
  try {
    return await db.transaction(async (tx): Promise<Confirmed> => {
      const [link] = await tx
        .select({ readerId: emailTokens.readerId, email: emailTokens.email })
        .from(emailTokens)
        .where(
          and(
            eq(emailTokens.tokenHash, digest(token)),
            gt(emailTokens.expiresAt, now)
          )
        )
        .for("update")
      if (!link) return { ok: false, reason: "invalid" }
      const [reader] = await tx
        .update(readers)
        .set({ email: link.email })
        .where(eq(readers.id, link.readerId))
        .returning({ id: readers.id, name: readers.name })
      await tx
        .delete(emailTokens)
        .where(eq(emailTokens.readerId, link.readerId))
      await tx
        .delete(passwordTokens)
        .where(eq(passwordTokens.readerId, link.readerId))
      return { ok: true, reader }
    })
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "taken" }
    throw error
  }
}

// Frees a name held by a sign-up that was never confirmed: no address, no
// entries, and a link that has run out. A reader from before addresses has no
// link until they ask for one, so this never removes them untouched.
export async function releaseStaleName(
  db: Db,
  name: string,
  now = new Date()
): Promise<boolean> {
  const trimmed = name.trim()
  if (!trimmed || trimmed.includes("\u0000")) return false
  const links = db
    .select({ id: emailTokens.id })
    .from(emailTokens)
    .where(eq(emailTokens.readerId, readers.id))
  const liveLinks = db
    .select({ id: emailTokens.id })
    .from(emailTokens)
    .where(
      and(eq(emailTokens.readerId, readers.id), gt(emailTokens.expiresAt, now))
    )
  const owned = db
    .select({ id: entries.id })
    .from(entries)
    .where(eq(entries.readerId, readers.id))
  const released = await db
    .delete(readers)
    .where(
      and(
        sql`lower(${readers.name}) = lower(${trimmed})`,
        isNull(readers.email),
        notExists(owned),
        exists(links),
        notExists(liveLinks)
      )
    )
    .returning({ id: readers.id })
  return released.length > 0
}
