import { and, desc, eq, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { entries } from "./db/schema"
import type { EntryInput, Parsed, ReadingDates, WorkInput } from "./validation"

interface StoredEntry extends WorkInput, ReadingDates {
  id: number
}

// What anyone who may see the log gets. Private notes come as none at all.
export interface Entry extends StoredEntry {
  publicNotes: string
}

export interface OwnEntry extends StoredEntry {
  notes: string
  notesPublic: boolean
}

const shown = {
  id: entries.id,
  title: entries.title,
  creators: entries.creators,
  url: entries.url,
  isbn: entries.isbn,
  venue: entries.venue,
  doi: entries.doi,
  fandom: entries.fandom,
  wordCount: entries.wordCount,
  startedOn: entries.startedOn,
  finishedOn: entries.finishedOn,
}

const own = {
  ...shown,
  notes: entries.notes,
  notesPublic: entries.notesPublic,
}

// The database leaves private notes out, so they never reach this process.
const publicNotes = sql<string>`case when ${entries.notesPublic} then ${entries.notes} else '' end`

const newestFirst = [
  sql`${entries.finishedOn} desc nulls first`,
  desc(entries.id),
]

export async function listEntries(db: Db, readerId: number): Promise<Entry[]> {
  return db
    .select({ ...shown, publicNotes })
    .from(entries)
    .where(eq(entries.readerId, readerId))
    .orderBy(...newestFirst)
}

// Returns private notes too, so it is only for the reader's own log.
export async function listOwnEntries(
  db: Db,
  readerId: number
): Promise<OwnEntry[]> {
  return db
    .select(own)
    .from(entries)
    .where(eq(entries.readerId, readerId))
    .orderBy(...newestFirst)
}

// Null when the entry is not the reader's own. Private notes included.
export async function findOwnEntry(
  db: Db,
  readerId: number,
  id: number
): Promise<OwnEntry | null> {
  const [entry] = await db
    .select(own)
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.readerId, readerId)))
  return entry ?? null
}

export async function addEntry(
  db: Db,
  readerId: number,
  entry: EntryInput
): Promise<number> {
  const [{ id }] = await db
    .insert(entries)
    .values({ ...entry, readerId })
    .returning({ id: entries.id })
  return id
}

// False when the entry is not the reader's own.
export async function updateEntry(
  db: Db,
  readerId: number,
  id: number,
  entry: EntryInput
): Promise<boolean> {
  const updated = await db
    .update(entries)
    .set(entry)
    .where(and(eq(entries.id, id), eq(entries.readerId, readerId)))
    .returning({ id: entries.id })
  return updated.length > 0
}

// Works out the new entry from the stored one, which stays locked meanwhile, so
// changes to different fields at once are both kept. Null when the entry is
// not the reader's own.
export async function changeEntry(
  db: Db,
  readerId: number,
  id: number,
  change: (stored: OwnEntry) => Parsed<EntryInput>
): Promise<Parsed<OwnEntry> | null> {
  const mine = and(eq(entries.id, id), eq(entries.readerId, readerId))
  return db.transaction(async (tx) => {
    const [stored] = await tx
      .select(own)
      .from(entries)
      .where(mine)
      .for("update")
    if (!stored) return null
    const changed = change(stored)
    if (!changed.ok) return changed
    await tx.update(entries).set(changed.value).where(mine)
    return { ok: true, value: { ...changed.value, id } }
  })
}

// False when the entry is not the reader's own.
export async function deleteEntry(
  db: Db,
  readerId: number,
  id: number
): Promise<boolean> {
  const deleted = await db
    .delete(entries)
    .where(and(eq(entries.id, id), eq(entries.readerId, readerId)))
    .returning({ id: entries.id })
  return deleted.length > 0
}
