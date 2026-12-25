import { asc, eq, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { readers } from "./db/schema"

export interface Reader {
  id: number
  name: string
}

export async function findReaderByName(
  db: Db,
  name: string
): Promise<(Reader & { passwordHash: string }) | null> {
  const trimmed = name.trim()
  if (!trimmed) return null
  const [reader] = await db
    .select({
      id: readers.id,
      name: readers.name,
      passwordHash: readers.passwordHash,
    })
    .from(readers)
    .where(sql`lower(${readers.name}) = lower(${trimmed})`)
  return reader ?? null
}

export async function listReaders(db: Db): Promise<Reader[]> {
  return db
    .select({ id: readers.id, name: readers.name })
    .from(readers)
    .orderBy(asc(readers.name))
}

export async function updatePassword(
  db: Db,
  readerId: number,
  passwordHash: string
): Promise<void> {
  await db.update(readers).set({ passwordHash }).where(eq(readers.id, readerId))
}
