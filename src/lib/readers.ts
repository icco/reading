import { eq, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { readers } from "./db/schema"

export interface Reader {
  id: number
  name: string
}

export interface StoredReader extends Reader {
  passwordHash: string
  isPublic: boolean
}

export interface ReaderPage extends Reader {
  isPublic: boolean
  own: boolean
}

// The address of a reader's log. Names are unique whatever their case.
export function readerPath(name: string): string {
  return `/readers/${encodeURIComponent(name.toLowerCase())}`
}

export async function findReaderByName(
  db: Db,
  name: string
): Promise<StoredReader | null> {
  const trimmed = name.trim()
  if (!trimmed) return null
  const [reader] = await db
    .select({
      id: readers.id,
      name: readers.name,
      passwordHash: readers.passwordHash,
      isPublic: readers.isPublic,
    })
    .from(readers)
    .where(sql`lower(${readers.name}) = lower(${trimmed})`)
  return reader ?? null
}

// The one place that decides who may see a reader's log: anyone when it is
// public, otherwise only the reader. A hidden log looks like a missing one.
export async function getReaderPage(
  db: Db,
  viewer: Reader | null,
  name: string
): Promise<ReaderPage | null> {
  const reader = await findReaderByName(db, name)
  if (!reader) return null
  const own = reader.id === viewer?.id
  if (!reader.isPublic && !own) return null
  return { id: reader.id, name: reader.name, isPublic: reader.isPublic, own }
}

export async function updatePassword(
  db: Db,
  readerId: number,
  passwordHash: string
): Promise<void> {
  await db.update(readers).set({ passwordHash }).where(eq(readers.id, readerId))
}
