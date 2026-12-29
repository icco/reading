import { and, desc, eq, isNotNull, isNull, lte, or } from "drizzle-orm"

import type { Db } from "./db/client"
import { apiKeys, readers } from "./db/schema"
import type { Reader } from "./readers"
import { digest, newToken, usable } from "./tokens"

// Lets a reader, and a secret scanner, tell what a stray key belongs to.
const PREFIX = "reading_"
const USED_EVERY_MS = 60_000

export interface ApiKeyInput {
  name: string
  // Whether the key may change the log, or only read it.
  canWrite: boolean
}

export interface ApiKey extends ApiKeyInput {
  id: number
  createdAt: Date
  lastUsedAt: Date | null
}

// The key is returned this once. Only its digest is stored.
export async function createApiKey(
  db: Db,
  readerId: number,
  input: ApiKeyInput
): Promise<string> {
  const key = PREFIX + newToken()
  await db
    .insert(apiKeys)
    .values({ ...input, readerId, tokenHash: digest(key) })
  return key
}

export async function listApiKeys(db: Db, readerId: number): Promise<ApiKey[]> {
  return db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      canWrite: apiKeys.canWrite,
      createdAt: apiKeys.createdAt,
      lastUsedAt: apiKeys.lastUsedAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.readerId, readerId))
    .orderBy(desc(apiKeys.id))
}

// False when the key is not the reader's own.
export async function deleteApiKey(
  db: Db,
  readerId: number,
  id: number
): Promise<boolean> {
  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, id), eq(apiKeys.readerId, readerId)))
    .returning({ id: apiKeys.id })
  return deleted.length > 0
}

// A key, like a session, counts only while its reader has a confirmed address.
export async function readerForApiKey(
  db: Db,
  key: string,
  now = new Date()
): Promise<{ reader: Reader; canWrite: boolean } | null> {
  if (!key.startsWith(PREFIX) || !usable(key)) return null
  const [found] = await db
    .select({
      id: apiKeys.id,
      canWrite: apiKeys.canWrite,
      reader: { id: readers.id, name: readers.name },
    })
    .from(apiKeys)
    .innerJoin(readers, eq(readers.id, apiKeys.readerId))
    .where(and(eq(apiKeys.tokenHash, digest(key)), isNotNull(readers.email)))
  if (!found) return null
  // Once a minute is enough to show, and spares a write on every request.
  const stale = new Date(now.getTime() - USED_EVERY_MS)
  await db
    .update(apiKeys)
    .set({ lastUsedAt: now })
    .where(
      and(
        eq(apiKeys.id, found.id),
        or(isNull(apiKeys.lastUsedAt), lte(apiKeys.lastUsedAt, stale))
      )
    )
  return { reader: found.reader, canWrite: found.canWrite }
}
