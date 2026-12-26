import { and, asc, count, desc, eq, ne, sql } from "drizzle-orm"

import type { Db } from "./db/client"
import { readers, readings, works } from "./db/schema"
import type { Kind } from "./kinds"
import type { Reader } from "./readers"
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

export interface LogEntry {
  readingId: number
  workId: number
  kind: Kind
  title: string
  creators: string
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
  owner: Reader
  readings: WorkReading[]
}

export async function listReadings(
  db: Db,
  readerId: number,
  kind?: Kind
): Promise<LogEntry[]> {
  return db
    .select({
      readingId: readings.id,
      workId: works.id,
      kind: works.kind,
      title: works.title,
      creators: works.creators,
      startedOn: readings.startedOn,
      finishedOn: readings.finishedOn,
    })
    .from(readings)
    .innerJoin(works, eq(works.id, readings.workId))
    .where(
      and(
        eq(readings.readerId, readerId),
        kind === undefined ? undefined : eq(works.kind, kind)
      )
    )
    .orderBy(sql`${readings.finishedOn} desc nulls first`, desc(readings.id))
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

// What makes two of a reader's entries the same work: kind, title and author,
// whatever the case. Another reader's entry is never the same work.
function sameWork(readerId: number, work: WorkInput) {
  return and(
    eq(works.readerId, readerId),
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
      .where(sameWork(readerId, work))
      .orderBy(asc(works.id))
      .limit(1)
    const workId =
      existing?.id ??
      (
        await tx
          .insert(works)
          .values({ ...work, readerId })
          .returning({ id: works.id })
      )[0].id
    await tx.insert(readings).values({ workId, readerId, ...dates })
    return { workId, created: !existing }
  })
}

async function loadWork(db: Db, id: number) {
  const [row] = await db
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
      ownerId: readers.id,
      ownerName: readers.name,
      ownerIsPublic: readers.isPublic,
    })
    .from(works)
    .innerJoin(readers, eq(readers.id, works.readerId))
    .where(eq(works.id, id))
  if (!row) return null
  const { ownerId, ownerName, ownerIsPublic, ...work } = row
  return { work, owner: { id: ownerId, name: ownerName }, ownerIsPublic }
}

async function withReadings(
  db: Db,
  loaded: NonNullable<Awaited<ReturnType<typeof loadWork>>>
): Promise<WorkDetail> {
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
    .where(eq(readings.workId, loaded.work.id))
    .orderBy(asc(readings.id))
  return { ...loaded.work, owner: loaded.owner, readings: workReadings }
}

// Whoever asks. Pages use getVisibleWork.
export async function getWork(db: Db, id: number): Promise<WorkDetail | null> {
  const loaded = await loadWork(db, id)
  return loaded && withReadings(db, loaded)
}

// The one place that decides who may see a work: anyone when its owner's log
// is public, otherwise only its owner. A hidden work looks like a missing one.
export async function getVisibleWork(
  db: Db,
  viewer: Reader | null,
  id: number
): Promise<WorkDetail | null> {
  const loaded = await loadWork(db, id)
  if (!loaded) return null
  if (!loaded.ownerIsPublic && loaded.owner.id !== viewer?.id) return null
  return withReadings(db, loaded)
}

// A reader has a work once, so an edit that makes this work the same as
// another of theirs folds it into that one: its readings move, and its details
// fill the other's blanks. Returns the id of the work that holds the readings
// afterwards, or null when the work is not the reader's own.
export async function editOwnWork(
  db: Db,
  readerId: number,
  id: number,
  work: WorkInput
): Promise<number | null> {
  const own = and(eq(works.id, id), eq(works.readerId, readerId))
  return db.transaction(async (tx) => {
    const [other] = await tx
      .select()
      .from(works)
      .where(and(sameWork(readerId, work), ne(works.id, id)))
      .orderBy(asc(works.id))
      .limit(1)
    if (!other) {
      const updated = await tx
        .update(works)
        .set(work)
        .where(own)
        .returning({ id: works.id })
      return updated.length > 0 ? id : null
    }
    await tx
      .update(readings)
      .set({ workId: other.id })
      .where(and(eq(readings.workId, id), eq(readings.readerId, readerId)))
    const [removed] = await tx
      .delete(works)
      .where(own)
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
    .where(and(eq(works.id, workId), eq(works.readerId, readerId)))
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
