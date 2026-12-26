import { and, desc, eq, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { readings, works } from "./db/schema"
import type { ReadingDates, WorkInput } from "./validation"

// A work and its one reading.
export interface LogEntry extends WorkInput, ReadingDates {
  workId: number
  readingId: number
}

export async function listReadings(
  db: Db,
  readerId: number
): Promise<LogEntry[]> {
  return (
    db
      .select({
        readingId: readings.id,
        workId: works.id,
        title: works.title,
        creators: works.creators,
        url: works.url,
        isbn: works.isbn,
        venue: works.venue,
        doi: works.doi,
        fandom: works.fandom,
        wordCount: works.wordCount,
        startedOn: readings.startedOn,
        finishedOn: readings.finishedOn,
      })
      .from(readings)
      .innerJoin(works, eq(works.id, readings.workId))
      // A reading's reader is its work's owner, and works are indexed by owner.
      .where(eq(works.readerId, readerId))
      .orderBy(sql`${readings.finishedOn} desc nulls first`, desc(readings.id))
  )
}

export async function addWorkWithReading(
  db: Db,
  readerId: number,
  work: WorkInput,
  dates: ReadingDates
): Promise<{ workId: number; readingId: number }> {
  return db.transaction(async (tx) => {
    const [{ workId }] = await tx
      .insert(works)
      .values({ ...work, readerId })
      .returning({ workId: works.id })
    const [{ readingId }] = await tx
      .insert(readings)
      .values({ workId, readerId, ...dates })
      .returning({ readingId: readings.id })
    return { workId, readingId }
  })
}

// False when the entry is not the reader's own.
export async function updateEntry(
  db: Db,
  readerId: number,
  workId: number,
  work: WorkInput,
  dates: ReadingDates
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(works)
      .set(work)
      .where(and(eq(works.id, workId), eq(works.readerId, readerId)))
      .returning({ id: works.id })
    if (updated.length === 0) return false
    await tx.update(readings).set(dates).where(eq(readings.workId, workId))
    return true
  })
}

// The database removes the reading and its notes with the work. False when the
// entry is not the reader's own.
export async function deleteEntry(
  db: Db,
  readerId: number,
  workId: number
): Promise<boolean> {
  const deleted = await db
    .delete(works)
    .where(and(eq(works.id, workId), eq(works.readerId, readerId)))
    .returning({ id: works.id })
  return deleted.length > 0
}
