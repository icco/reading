import { and, eq, isNull, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { emailTokens, passwordTokens, readers } from "./db/schema"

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
  // Postgres cannot hold a NUL, so no reader has one in their name.
  if (!trimmed || trimmed.includes("\u0000")) return null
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

// Null when the name is taken, whatever its case. The database decides, so
// two sign-ups for one name at once cannot both get it.
export async function createReader(
  db: Db,
  name: string,
  passwordHash: string
): Promise<Reader | null> {
  const [reader] = await db
    .insert(readers)
    .values({ name, passwordHash })
    .onConflictDoNothing()
    .returning({ id: readers.id, name: readers.name })
  return reader ?? null
}

// The reader who confirmed this address, whatever its case. An address still
// waiting to be confirmed finds nobody.
export async function findReaderByEmail(
  db: Db,
  email: string
): Promise<(Reader & { email: string }) | null> {
  const trimmed = email.trim()
  if (!trimmed || trimmed.includes("\u0000")) return null
  const [reader] = await db
    .select({ id: readers.id, name: readers.name, email: readers.email })
    .from(readers)
    .where(sql`lower(${readers.email}) = lower(${trimmed})`)
  return reader?.email ? { ...reader, email: reader.email } : null
}

export interface Login extends Reader {
  passwordHash: string
}

const login = {
  id: readers.id,
  name: readers.name,
  passwordHash: readers.passwordHash,
}

// What signing in needs. Only a confirmed address finds a reader.
export async function findLogin(db: Db, email: string): Promise<Login | null> {
  const trimmed = email.trim()
  if (!trimmed || trimmed.includes("\u0000")) return null
  const [reader] = await db
    .select(login)
    .from(readers)
    .where(sql`lower(${readers.email}) = lower(${trimmed})`)
  return reader ?? null
}

// What the email step needs. A reader who confirmed an address is not found:
// names are public, and this must not become a second way to try passwords.
export async function findUnconfirmedLogin(
  db: Db,
  name: string
): Promise<Login | null> {
  const trimmed = name.trim()
  if (!trimmed || trimmed.includes("\u0000")) return null
  const [reader] = await db
    .select(login)
    .from(readers)
    .where(
      and(
        sql`lower(${readers.name}) = lower(${trimmed})`,
        isNull(readers.email)
      )
    )
  return reader ?? null
}

// Null until the reader has confirmed an address.
export async function findReaderEmail(
  db: Db,
  readerId: number
): Promise<string | null> {
  const [reader] = await db
    .select({ email: readers.email })
    .from(readers)
    .where(eq(readers.id, readerId))
  return reader?.email ?? null
}

export async function setPublic(
  db: Db,
  readerId: number,
  isPublic: boolean
): Promise<void> {
  await db.update(readers).set({ isPublic }).where(eq(readers.id, readerId))
}

// The database removes the reader's works, readings, notes and sessions with
// them. False when there was no such reader.
export async function deleteReader(db: Db, readerId: number): Promise<boolean> {
  const deleted = await db
    .delete(readers)
    .where(eq(readers.id, readerId))
    .returning({ id: readers.id })
  return deleted.length > 0
}

// A link waiting to be used goes too, to confirm an address or to reset the
// password: whoever asked for it knew the old password or held the mailbox
// before. The links are removed first, the order confirmEmail locks in.
export async function updatePassword(
  db: Db,
  readerId: number,
  passwordHash: string
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(emailTokens).where(eq(emailTokens.readerId, readerId))
    await tx.delete(passwordTokens).where(eq(passwordTokens.readerId, readerId))
    await tx
      .update(readers)
      .set({ passwordHash })
      .where(eq(readers.id, readerId))
  })
}
