import { and, asc, count, desc, eq, ne, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { readers, readings, works } from "./db/schema"
import type { Kind } from "./kinds"
import type { ReadingDates, WorkInput } from "./validation"

export interface LogRow {
  readingId: number
  workId: number
  kind: Kind
  title: string
  creators: string
  reader: string
  startedOn: string | null
  finishedOn: string | null
}

export interface WorkReading extends ReadingDates {
  id: number
  readerId: number
  reader: string
}

export interface WorkDetail extends WorkInput {
  id: number
  readings: WorkReading[]
}

export async function listLog(
  db: Db,
  filter: { reader?: string; kind?: Kind } = {}
): Promise<LogRow[]> {
  return db
    .select({
      readingId: readings.id,
      workId: works.id,
      kind: works.kind,
      title: works.title,
      creators: works.creators,
      reader: readers.name,
      startedOn: readings.startedOn,
      finishedOn: readings.finishedOn,
    })
    .from(readings)
    .innerJoin(works, eq(works.id, readings.workId))
    .innerJoin(readers, eq(readers.id, readings.readerId))
    .where(
      and(
        filter.reader === undefined
          ? undefined
          : sql`lower(${readers.name}) = lower(${filter.reader})`,
        filter.kind === undefined ? undefined : eq(works.kind, filter.kind)
      )
    )
    .orderBy(sql`${readings.finishedOn} desc nulls first`, desc(readings.id))
}

// What makes two entries the same work: kind, title and author, whatever the case.
function sameWork(work: WorkInput) {
  return and(
    eq(works.kind, work.kind),
    sql`lower(${works.title}) = lower(${work.title.trim()})`,
    sql`lower(${works.creators}) = lower(${work.creators.trim()})`
  )
}

export async function addWorkWithReading(
  db: Db,
  readerId: number,
  work: WorkInput,
  dates: ReadingDates
): Promise<{ workId: number; created: boolean }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: works.id })
      .from(works)
      .where(sameWork(work))
      .orderBy(asc(works.id))
      .limit(1)
    const workId =
      existing?.id ??
      (await tx.insert(works).values(work).returning({ id: works.id }))[0].id
    await tx.insert(readings).values({ workId, readerId, ...dates })
    return { workId, created: !existing }
  })
}

export async function getWork(db: Db, id: number): Promise<WorkDetail | null> {
  const [work] = await db
    .select({
      id: works.id,
      kind: works.kind,
      title: works.title,
      creators: works.creators,
      url: works.url,
      isbn: works.isbn,
      venue: works.venue,
      doi: works.doi,
      fandom: works.fandom,
      wordCount: works.wordCount,
    })
    .from(works)
    .where(eq(works.id, id))
  if (!work) return null
  const workReadings = await db
    .select({
      id: readings.id,
      readerId: readings.readerId,
      reader: readers.name,
      startedOn: readings.startedOn,
      finishedOn: readings.finishedOn,
    })
    .from(readings)
    .innerJoin(readers, eq(readers.id, readings.readerId))
    .where(eq(readings.workId, id))
    .orderBy(asc(readings.id))
  return { ...work, readings: workReadings }
}

export async function updateWork(
  db: Db,
  id: number,
  work: WorkInput
): Promise<boolean> {
  const updated = await db
    .update(works)
    .set(work)
    .where(eq(works.id, id))
    .returning({ id: works.id })
  return updated.length > 0
}

// A work exists once, so an edit that makes this work the same as another
// folds it into that one: its readings move, and its details fill the other's
// blanks. Returns the id of the work that holds the readings afterwards.
export async function editWork(
  db: Db,
  id: number,
  work: WorkInput
): Promise<number | null> {
  const [other] = await db
    .select()
    .from(works)
    .where(and(sameWork(work), ne(works.id, id)))
    .orderBy(asc(works.id))
    .limit(1)
  if (!other) return (await updateWork(db, id, work)) ? id : null
  return db.transaction(async (tx) => {
    await tx
      .update(readings)
      .set({ workId: other.id })
      .where(eq(readings.workId, id))
    const [removed] = await tx
      .delete(works)
      .where(eq(works.id, id))
      .returning({ id: works.id })
    if (!removed) return null
    await tx
      .update(works)
      .set({
        url: other.url ?? work.url,
        isbn: other.isbn ?? work.isbn,
        venue: other.venue ?? work.venue,
        doi: other.doi ?? work.doi,
        fandom: other.fandom ?? work.fandom,
        wordCount: other.wordCount ?? work.wordCount,
      })
      .where(eq(works.id, other.id))
    return other.id
  })
}

export async function addReading(
  db: Db,
  readerId: number,
  workId: number,
  dates: ReadingDates
): Promise<number | null> {
  const [work] = await db
    .select({ id: works.id })
    .from(works)
    .where(eq(works.id, workId))
  if (!work) return null
  const [reading] = await db
    .insert(readings)
    .values({ workId, readerId, ...dates })
    .returning({ id: readings.id })
  return reading.id
}

export async function updateReading(
  db: Db,
  readerId: number,
  readingId: number,
  dates: ReadingDates
): Promise<boolean> {
  const updated = await db
    .update(readings)
    .set(dates)
    .where(and(eq(readings.id, readingId), eq(readings.readerId, readerId)))
    .returning({ id: readings.id })
  return updated.length > 0
}

export async function deleteReading(
  db: Db,
  readerId: number,
  readingId: number
): Promise<{ workId: number; workDeleted: boolean } | null> {
  return db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(readings)
      .where(and(eq(readings.id, readingId), eq(readings.readerId, readerId)))
      .returning({ workId: readings.workId })
    if (!deleted) return null
    const [{ left }] = await tx
      .select({ left: count() })
      .from(readings)
      .where(eq(readings.workId, deleted.workId))
    if (left === 0) await tx.delete(works).where(eq(works.id, deleted.workId))
    return { workId: deleted.workId, workDeleted: left === 0 }
  })
}
