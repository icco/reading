import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { notes, readings, works } from "./db/schema"
import { addReader, resetDb, testDb } from "./db/testing"
import type { Reader } from "./readers"
import type { WorkInput } from "./validation"
import {
  addReading,
  addWorkWithReading,
  deleteReading,
  editWork,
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

describe("editing a work", () => {
  const typo = input({ title: "The Disposessed" })

  it("saves the details when no other work matches", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, typo, none)
    const changed = input({ isbn: "9780061054884" })
    expect(await editWork(db, workId, changed)).toBe(workId)
    expect(await getWork(db, workId)).toMatchObject(changed)
  })

  it("does not take the work for a match with itself", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const changed = input({ title: "the dispossessed", venue: "Harper" })
    expect(await editWork(db, workId, changed)).toBe(workId)
    expect(await getWork(db, workId)).toMatchObject(changed)
    expect(await db.select().from(works)).toHaveLength(1)
  })

  it("is null for a work that does not exist", async () => {
    await addWorkWithReading(db, ada.id, input(), none)
    expect(await editWork(db, 999999, input())).toBeNull()
    expect(await db.select().from(readings)).toHaveLength(1)
  })

  it("folds the work into another one it now matches", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const theirs = await addWorkWithReading(db, grace.id, input(), none)
    const fixed = input({
      title: " the dispossessed ",
      creators: "URSULA K. LE GUIN",
    })
    expect(await editWork(db, mine.workId, fixed)).toBe(theirs.workId)
    expect(await getWork(db, mine.workId)).toBeNull()
    const kept = await getWork(db, theirs.workId)
    expect(kept).toMatchObject(input())
    expect(kept!.readings.map((reading) => reading.reader).sort()).toEqual([
      "Ada",
      "Grace",
    ])
    expect(await db.select().from(works)).toHaveLength(1)
  })

  it("keeps the notes on a reading that moved", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const [reading] = (await getWork(db, mine.workId))!.readings
    await db.insert(notes).values({ readingId: reading.id, body: "Anarres" })
    const theirs = await addWorkWithReading(db, grace.id, input(), none)
    await editWork(db, mine.workId, input())
    const moved = (await getWork(db, theirs.workId))!.readings.find(
      (row) => row.reader === "Ada"
    )
    expect(moved!.id).toBe(reading.id)
    expect(await db.select().from(notes)).toMatchObject([
      { readingId: reading.id, body: "Anarres" },
    ])
  })

  it("fills the other work's blanks and keeps what it had", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const theirs = await addWorkWithReading(
      db,
      grace.id,
      input({ url: "https://example.com/theirs" }),
      none
    )
    const fixed = input({
      url: "https://example.com/mine",
      isbn: "9780061054884",
    })
    await editWork(db, mine.workId, fixed)
    expect(await getWork(db, theirs.workId)).toMatchObject({
      url: "https://example.com/theirs",
      isbn: "9780061054884",
    })
  })

  it("leaves a work of another kind or author alone", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    await addWorkWithReading(db, grace.id, input({ kind: "paper" }), none)
    await addWorkWithReading(db, grace.id, input({ creators: "Le Guin" }), none)
    expect(await editWork(db, mine.workId, input())).toBe(mine.workId)
    expect(await db.select().from(works)).toHaveLength(3)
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
