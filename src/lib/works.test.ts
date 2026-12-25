import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { notes, readings, works } from "./db/schema"
import { addReader, resetDb, testDb } from "./db/testing"
import type { Reader } from "./readers"
import type { WorkInput } from "./validation"
import {
  addReading,
  addWorkWithReading,
  deleteReading,
  getWork,
  listLog,
  updateReading,
  updateWork,
} from "./works"

const db = testDb()
let ada: Reader
let grace: Reader

const none = { startedOn: null, finishedOn: null }

function input(fields: Partial<WorkInput> = {}): WorkInput {
  return {
    kind: "book",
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

describe("adding a work", () => {
  it("stores the work with the reader's reading", async () => {
    const dates = { startedOn: "2026-11-20", finishedOn: "2026-12-03" }
    const { workId, created } = await addWorkWithReading(
      db,
      ada.id,
      input({ url: "https://example.com", isbn: "9780061054884" }),
      dates
    )
    expect(created).toBe(true)
    expect(await getWork(db, workId)).toEqual({
      ...input({ url: "https://example.com", isbn: "9780061054884" }),
      id: workId,
      readings: [
        { id: expect.any(Number), readerId: ada.id, reader: "Ada", ...dates },
      ],
    })
  })

  it("adds a reading to a matching work instead of a second work", async () => {
    const first = await addWorkWithReading(db, ada.id, input(), none)
    const second = await addWorkWithReading(
      db,
      grace.id,
      input({ title: " the dispossessed ", creators: "URSULA K. LE GUIN" }),
      none
    )
    expect(second).toEqual({ workId: first.workId, created: false })
    expect(await db.select().from(works)).toHaveLength(1)
    const work = await getWork(db, first.workId)
    expect(work?.title).toBe("The Dispossessed")
    expect(work?.readings.map((reading) => reading.reader)).toEqual([
      "Ada",
      "Grace",
    ])
  })

  it("treats another kind or author as a different work", async () => {
    const book = await addWorkWithReading(db, ada.id, input(), none)
    const paper = await addWorkWithReading(
      db,
      ada.id,
      input({ kind: "paper" }),
      none
    )
    const other = await addWorkWithReading(
      db,
      ada.id,
      input({ creators: "Someone Else" }),
      none
    )
    expect(new Set([book.workId, paper.workId, other.workId]).size).toBe(3)
    expect(paper.created).toBe(true)
  })
})

describe("the log", () => {
  async function seed() {
    await addWorkWithReading(db, ada.id, input(), {
      startedOn: null,
      finishedOn: "2026-03-05",
    })
    await addWorkWithReading(
      db,
      grace.id,
      input({
        kind: "paper",
        title: "Attention Is All You Need",
        creators: "",
      }),
      none
    )
    await addWorkWithReading(
      db,
      ada.id,
      input({ kind: "fanfic", title: "A Fic", creators: "someone" }),
      { startedOn: null, finishedOn: "2025-12-31" }
    )
    await addWorkWithReading(db, grace.id, input(), {
      startedOn: null,
      finishedOn: "2026-03-05",
    })
  }

  it("lists unfinished readings first, then the newest finish", async () => {
    await seed()
    const log = await listLog(db)
    expect(log.map((row) => [row.title, row.reader, row.finishedOn])).toEqual([
      ["Attention Is All You Need", "Grace", null],
      ["The Dispossessed", "Grace", "2026-03-05"],
      ["The Dispossessed", "Ada", "2026-03-05"],
      ["A Fic", "Ada", "2025-12-31"],
    ])
    expect(log[0]).toEqual({
      readingId: expect.any(Number),
      workId: expect.any(Number),
      kind: "paper",
      title: "Attention Is All You Need",
      creators: "",
      reader: "Grace",
      startedOn: null,
      finishedOn: null,
    })
  })

  it("filters by reader whatever the case", async () => {
    await seed()
    const log = await listLog(db, { reader: "ADA" })
    expect(log.map((row) => row.title)).toEqual(["The Dispossessed", "A Fic"])
  })

  it("filters by kind", async () => {
    await seed()
    const log = await listLog(db, { kind: "fanfic" })
    expect(log.map((row) => row.title)).toEqual(["A Fic"])
  })

  it("combines both filters", async () => {
    await seed()
    expect(await listLog(db, { reader: "grace", kind: "book" })).toHaveLength(1)
    expect(await listLog(db, { reader: "grace", kind: "fanfic" })).toEqual([])
  })

  it("is empty for a reader nobody has heard of", async () => {
    await seed()
    expect(await listLog(db, { reader: "nobody" })).toEqual([])
    expect(await listLog(db, { reader: "%" })).toEqual([])
  })
})

describe("a work", () => {
  it("is null when it does not exist", async () => {
    expect(await getWork(db, 999999)).toBeNull()
  })

  it("can have its details changed", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const changed = input({ title: "The Dispossessed: An Ambiguous Utopia" })
    expect(await updateWork(db, workId, changed)).toBe(true)
    expect(await getWork(db, workId)).toMatchObject(changed)
  })

  it("reports a change to a work that does not exist", async () => {
    expect(await updateWork(db, 999999, input())).toBe(false)
  })
})

describe("readings", () => {
  it("can be added again for a re-read or by another reader", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const again = await addReading(db, ada.id, workId, {
      startedOn: null,
      finishedOn: "2026-12-03",
    })
    const hers = await addReading(db, grace.id, workId, none)
    expect(again).toEqual(expect.any(Number))
    expect(hers).toEqual(expect.any(Number))
    expect((await getWork(db, workId))?.readings).toHaveLength(3)
  })

  it("cannot be added to a work that does not exist", async () => {
    expect(await addReading(db, ada.id, 999999, none)).toBeNull()
    expect(await db.select().from(readings)).toEqual([])
  })

  it("can have their dates changed by their reader", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const [reading] = (await getWork(db, workId))!.readings
    const dates = { startedOn: "2025-05-20", finishedOn: "2025-06-01" }
    expect(await updateReading(db, ada.id, reading.id, dates)).toBe(true)
    expect((await getWork(db, workId))?.readings[0]).toMatchObject(dates)
  })

  it("cannot be changed by another reader", async () => {
    const dates = { startedOn: null, finishedOn: "2026-03-05" }
    const { workId } = await addWorkWithReading(db, ada.id, input(), dates)
    const [reading] = (await getWork(db, workId))!.readings
    expect(await updateReading(db, grace.id, reading.id, none)).toBe(false)
    expect((await getWork(db, workId))?.readings[0]).toMatchObject(dates)
  })

  it("cannot be deleted by another reader", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const [reading] = (await getWork(db, workId))!.readings
    expect(await deleteReading(db, grace.id, reading.id)).toBeNull()
    expect(await deleteReading(db, grace.id, 999999)).toBeNull()
    expect((await getWork(db, workId))?.readings).toHaveLength(1)
  })

  it("leave the work when another reading remains", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    await addReading(db, grace.id, workId, none)
    const [reading] = (await getWork(db, workId))!.readings
    expect(await deleteReading(db, ada.id, reading.id)).toEqual({
      workId,
      workDeleted: false,
    })
    expect((await getWork(db, workId))?.readings).toHaveLength(1)
  })

  it("take the work and their notes with them when they are the last", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const [reading] = (await getWork(db, workId))!.readings
    await db.insert(notes).values({ readingId: reading.id, body: "Anarres" })
    expect(await deleteReading(db, ada.id, reading.id)).toEqual({
      workId,
      workDeleted: true,
    })
    expect(await getWork(db, workId)).toBeNull()
    expect(await db.select().from(notes)).toEqual([])
  })
})
