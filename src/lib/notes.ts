import { and, asc, eq, inArray } from "drizzle-orm"

import type { Db } from "./db/client"
import { notes, readings, works } from "./db/schema"
import type { Reader } from "./readers"

export interface Note {
  id: number
  readingId: number
  body: string
  createdAt: Date
}

function ownReadings(db: Db, readerId: number) {
  return db
    .select({ id: readings.id })
    .from(readings)
    .where(eq(readings.readerId, readerId))
}

// Notes are private: every read goes through here and returns only the notes
// the viewer wrote, whether or not their log is public.
export async function listNotes(db: Db, viewer: Reader): Promise<Note[]> {
  return (
    db
      .select({
        id: notes.id,
        readingId: notes.readingId,
        body: notes.body,
        createdAt: notes.createdAt,
      })
      .from(notes)
      .innerJoin(readings, eq(readings.id, notes.readingId))
      .innerJoin(works, eq(works.id, readings.workId))
      // A reading's reader is its work's owner, and works are indexed by owner.
      .where(eq(works.readerId, viewer.id))
      .orderBy(asc(notes.createdAt), asc(notes.id))
  )
}

export async function addNote(
  db: Db,
  readerId: number,
  readingId: number,
  body: string
): Promise<number | null> {
  const [reading] = await db
    .select({ id: readings.id })
    .from(readings)
    .where(and(eq(readings.id, readingId), eq(readings.readerId, readerId)))
  if (!reading) return null
  const [note] = await db
    .insert(notes)
    .values({ readingId, body })
    .returning({ id: notes.id })
  return note.id
}

export async function updateNote(
  db: Db,
  readerId: number,
  noteId: number,
  body: string
): Promise<boolean> {
  const updated = await db
    .update(notes)
    .set({ body })
    .where(
      and(
        eq(notes.id, noteId),
        inArray(notes.readingId, ownReadings(db, readerId))
      )
    )
    .returning({ id: notes.id })
  return updated.length > 0
}

export async function deleteNote(
  db: Db,
  readerId: number,
  noteId: number
): Promise<boolean> {
  const deleted = await db
    .delete(notes)
    .where(
      and(
        eq(notes.id, noteId),
        inArray(notes.readingId, ownReadings(db, readerId))
      )
    )
    .returning({ id: notes.id })
  return deleted.length > 0
}
