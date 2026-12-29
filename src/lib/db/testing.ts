import { eq, sql } from "drizzle-orm"

import type { EntryInput } from "../validation"
import { createDb, type Db } from "./client"
import { readers } from "./schema"

export function testDb(): Db {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("Tests need DATABASE_URL")
  return createDb(url)
}

export async function resetDb(db: Db): Promise<void> {
  await db.execute(sql`TRUNCATE readers RESTART IDENTITY CASCADE`)
}

// A reader who can sign in: their address is <name>@example.com.
export async function addReader(
  db: Db,
  name: string,
  passwordHash = "unset"
): Promise<{ id: number; name: string }> {
  const [reader] = await db
    .insert(readers)
    .values({ name, passwordHash, email: `${name.toLowerCase()}@example.com` })
    .returning({ id: readers.id, name: readers.name })
  return reader
}

// A reader with no confirmed address, as after sign-up or from before addresses.
export async function addUnconfirmedReader(
  db: Db,
  name: string,
  passwordHash = "unset"
): Promise<{ id: number; name: string }> {
  const [reader] = await db
    .insert(readers)
    .values({ name, passwordHash })
    .returning({ id: readers.id, name: readers.name })
  return reader
}

export async function makePublic(db: Db, readerId: number): Promise<void> {
  await db
    .update(readers)
    .set({ isPublic: true })
    .where(eq(readers.id, readerId))
}

export function entryInput(fields: Partial<EntryInput> = {}): EntryInput {
  return {
    title: "The Dispossessed",
    creators: "Ursula K. Le Guin",
    url: null,
    isbn: null,
    venue: null,
    doi: null,
    fandom: null,
    wordCount: null,
    startedOn: null,
    finishedOn: null,
    notes: "",
    notesPublic: false,
    ...fields,
  }
}
