import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { migrateOrExit } from "./boot"
import { createDb, migrate } from "./client"
import { notes, readers, readings, works } from "./schema"
import { addReader, resetDb, testDb } from "./testing"

const db = testDb()

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

async function addWorkWithNote(readerId: number) {
  const [work] = await db
    .insert(works)
    .values({ title: "The Dispossessed", readerId })
    .returning()
  const [reading] = await db
    .insert(readings)
    .values({ workId: work.id, readerId, finishedOn: "2026-12-03" })
    .returning()
  await db.insert(notes).values({ readingId: reading.id, body: "Anarres" })
  return work
}

describe("migrations", () => {
  it("can be applied again without error", async () => {
    await migrate(db)
    await expect(migrate(db)).resolves.toBeUndefined()
  })

  it("exit the process when the database cannot be reached", async () => {
    const unreachable = createDb("postgres://postgres@127.0.0.1:1/postgres")
    const exit = vi.fn()
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      await migrateOrExit(unreachable, exit)
      expect(exit).toHaveBeenCalledWith(1)
      expect(log).toHaveBeenCalledOnce()
    } finally {
      log.mockRestore()
      await unreachable.$client.end()
    }
  })
})

describe("schema", () => {
  it("keeps reader names unique whatever their case", async () => {
    await addReader(db, "Ada")
    await expect(addReader(db, "ada")).rejects.toThrow()
  })

  it("returns dates as the strings that were stored", async () => {
    const ada = await addReader(db, "Ada")
    const work = await addWorkWithNote(ada.id)
    const [reading] = await db
      .select()
      .from(readings)
      .where(eq(readings.workId, work.id))
    expect(reading.finishedOn).toBe("2026-12-03")
    expect(reading.startedOn).toBeNull()
  })

  it("removes a work's readings and notes with the work", async () => {
    const ada = await addReader(db, "Ada")
    const work = await addWorkWithNote(ada.id)
    await db.delete(works).where(eq(works.id, work.id))
    expect(await db.select().from(readings)).toEqual([])
    expect(await db.select().from(notes)).toEqual([])
  })

  it("removes a reader's works, readings and notes with the reader", async () => {
    const ada = await addReader(db, "Ada")
    await addWorkWithNote(ada.id)
    await db.delete(readers).where(eq(readers.id, ada.id))
    expect(await db.select().from(works)).toEqual([])
    expect(await db.select().from(readings)).toEqual([])
    expect(await db.select().from(notes)).toEqual([])
  })

  it("refuses a reading on another reader's work", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    const work = await addWorkWithNote(ada.id)
    await expect(
      db.insert(readings).values({ workId: work.id, readerId: grace.id })
    ).rejects.toThrow()
  })

  it("refuses a second reading on a work", async () => {
    const ada = await addReader(db, "Ada")
    const work = await addWorkWithNote(ada.id)
    await expect(
      db.insert(readings).values({ workId: work.id, readerId: ada.id })
    ).rejects.toThrow()
  })

  it("starts a new reader private", async () => {
    const ada = await addReader(db, "Ada")
    const [row] = await db.select().from(readers).where(eq(readers.id, ada.id))
    expect(row.isPublic).toBe(false)
  })
})
