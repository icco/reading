import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { notes, readings, works } from "./db/schema"
import { addReader, resetDb, testDb } from "./db/testing"
import type { Reader } from "./readers"
import type { WorkInput } from "./validation"
import {
  addWorkWithReading,
  deleteEntry,
  listReadings,
  updateEntry,
} from "./works"

const db = testDb()
let ada: Reader
let grace: Reader

const none = { startedOn: null, finishedOn: null }

function input(fields: Partial<WorkInput> = {}): WorkInput {
  return {
    title: "The Dispossessed",
    creators: "Ursula K. Le Guin",
    url: null,
    isbn: null,
    venue: null,
    doi: null,
    fandom: null,
    wordCount: null,
    ...fields,
  }
}

beforeEach(async () => {
  await resetDb(db)
  ada = await addReader(db, "Ada")
  grace = await addReader(db, "Grace")
})
afterAll(() => db.$client.end())

describe("adding an entry", () => {
  it("stores the details with the dates", async () => {
    const dates = { startedOn: "2026-11-20", finishedOn: "2026-12-03" }
    const work = input({ url: "https://example.com", isbn: "9780061054884" })
    const added = await addWorkWithReading(db, ada.id, work, dates)
    expect(await listReadings(db, ada.id)).toEqual([
      { ...work, ...dates, ...added },
    ])
  })

  it("makes a new entry every time, also for the same title and author", async () => {
    const first = await addWorkWithReading(db, ada.id, input(), none)
    const second = await addWorkWithReading(db, ada.id, input(), none)
    expect(second.workId).not.toBe(first.workId)
    expect(await listReadings(db, ada.id)).toHaveLength(2)
  })
})

describe("a reader's log", () => {
  async function seed() {
    await addWorkWithReading(db, ada.id, input(), {
      startedOn: null,
      finishedOn: "2026-03-05",
    })
    await addWorkWithReading(
      db,
      ada.id,
      input({ title: "Attention Is All You Need", creators: "" }),
      none
    )
    await addWorkWithReading(
      db,
      ada.id,
      input({ title: "A Fic", creators: "someone" }),
      { startedOn: null, finishedOn: "2025-12-31" }
    )
    await addWorkWithReading(
      db,
      ada.id,
      input({ title: "Piranesi", creators: "Susanna Clarke" }),
      { startedOn: null, finishedOn: "2026-03-05" }
    )
    await addWorkWithReading(db, grace.id, input({ title: "Hers" }), none)
  }

  it("lists unfinished readings first, then the newest finish", async () => {
    await seed()
    const log = await listReadings(db, ada.id)
    expect(log.map((row) => [row.title, row.finishedOn])).toEqual([
      ["Attention Is All You Need", null],
      ["Piranesi", "2026-03-05"],
      ["The Dispossessed", "2026-03-05"],
      ["A Fic", "2025-12-31"],
    ])
  })

  it("holds only that reader's readings", async () => {
    await seed()
    const log = await listReadings(db, grace.id)
    expect(log.map((row) => row.title)).toEqual(["Hers"])
  })

  it("is empty for a reader with no readings", async () => {
    expect(await listReadings(db, ada.id)).toEqual([])
  })
})

describe("editing an entry", () => {
  const changed = input({ title: "Piranesi", isbn: "9780061054884" })
  const dates = { startedOn: "2025-05-20", finishedOn: "2025-06-01" }

  it("saves the details and the dates, and touches no other entry", async () => {
    const mine = await addWorkWithReading(db, ada.id, input(), none)
    const other = await addWorkWithReading(db, ada.id, changed, none)
    expect(await updateEntry(db, ada.id, mine.workId, changed, dates)).toBe(
      true
    )
    expect(await listReadings(db, ada.id)).toEqual([
      { ...changed, ...none, ...other },
      { ...changed, ...dates, ...mine },
    ])
  })

  it("is refused for another reader, and changes nothing", async () => {
    const mine = await addWorkWithReading(db, ada.id, input(), none)
    expect(await updateEntry(db, grace.id, mine.workId, changed, dates)).toBe(
      false
    )
    expect(await listReadings(db, ada.id)).toEqual([
      { ...input(), ...none, ...mine },
    ])
  })

  it("is refused for an entry that does not exist", async () => {
    expect(await updateEntry(db, ada.id, 999999, changed, dates)).toBe(false)
  })
})

describe("deleting an entry", () => {
  it("removes its details, dates and notes, and no other entry", async () => {
    const mine = await addWorkWithReading(db, ada.id, input(), none)
    const other = await addWorkWithReading(db, ada.id, input(), none)
    await db.insert(notes).values([
      { readingId: mine.readingId, body: "Anarres" },
      { readingId: other.readingId, body: "Urras" },
    ])
    expect(await deleteEntry(db, ada.id, mine.workId)).toBe(true)
    expect(await db.select().from(works)).toMatchObject([{ id: other.workId }])
    expect(await db.select().from(readings)).toHaveLength(1)
    expect(await db.select().from(notes)).toMatchObject([{ body: "Urras" }])
  })

  it("is refused for another reader and for one that does not exist", async () => {
    const mine = await addWorkWithReading(db, ada.id, input(), none)
    expect(await deleteEntry(db, grace.id, mine.workId)).toBe(false)
    expect(await deleteEntry(db, ada.id, 999999)).toBe(false)
    expect(await listReadings(db, ada.id)).toHaveLength(1)
  })
})
