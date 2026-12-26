import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { notes, readings, works } from "./db/schema"
import { addReader, makePublic, resetDb, testDb } from "./db/testing"
import type { Reader } from "./readers"
import type { WorkInput } from "./validation"
import {
  addReading,
  addWorkWithReading,
  deleteReading,
  editOwnWork,
  getVisibleWork,
  getWork,
  listLog,
  listReadings,
  updateReading,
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
      owner: { id: ada.id, name: "Ada" },
      readings: [
        { id: expect.any(Number), readerId: ada.id, reader: "Ada", ...dates },
      ],
    })
  })

  it("adds a reading to the reader's own matching work", async () => {
    const first = await addWorkWithReading(db, ada.id, input(), none)
    const second = await addWorkWithReading(
      db,
      ada.id,
      input({ title: " the dispossessed ", creators: "URSULA K. LE GUIN" }),
      none
    )
    expect(second).toEqual({ workId: first.workId, created: false })
    expect(await db.select().from(works)).toHaveLength(1)
    const work = await getWork(db, first.workId)
    expect(work?.title).toBe("The Dispossessed")
    expect(work?.readings).toHaveLength(2)
  })

  it("gives another reader their own work for the same title", async () => {
    const hers = await addWorkWithReading(db, ada.id, input(), none)
    const mine = await addWorkWithReading(db, grace.id, input(), none)
    expect(mine.created).toBe(true)
    expect(mine.workId).not.toBe(hers.workId)
    expect((await getWork(db, hers.workId))?.readings).toHaveLength(1)
    expect((await getWork(db, mine.workId))?.owner).toEqual({
      id: grace.id,
      name: "Grace",
    })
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

describe("a reader's log", () => {
  async function seed() {
    await addWorkWithReading(db, ada.id, input(), {
      startedOn: null,
      finishedOn: "2026-03-05",
    })
    await addWorkWithReading(
      db,
      ada.id,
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
    expect(log[0]).toEqual({
      readingId: expect.any(Number),
      workId: expect.any(Number),
      kind: "paper",
      title: "Attention Is All You Need",
      creators: "",
      startedOn: null,
      finishedOn: null,
    })
  })

  it("holds only that reader's readings", async () => {
    await seed()
    const log = await listReadings(db, grace.id)
    expect(log.map((row) => row.title)).toEqual(["Hers"])
  })

  it("filters by kind", async () => {
    await seed()
    const log = await listReadings(db, ada.id, "fanfic")
    expect(log.map((row) => row.title)).toEqual(["A Fic"])
    expect(await listReadings(db, grace.id, "fanfic")).toEqual([])
  })

  it("is empty for a reader with no readings", async () => {
    expect(await listReadings(db, ada.id)).toEqual([])
  })
})

describe("a work", () => {
  it("is null when it does not exist", async () => {
    expect(await getWork(db, 999999)).toBeNull()
  })
})

describe("seeing a work", () => {
  async function seed() {
    const hers = await addWorkWithReading(db, ada.id, input(), none)
    const open = await addWorkWithReading(db, grace.id, input(), none)
    await makePublic(db, grace.id)
    return { hers: hers.workId, open: open.workId }
  }

  it("lets a private reader see their own", async () => {
    const { hers } = await seed()
    expect(await getVisibleWork(db, ada, hers)).toMatchObject({
      id: hers,
      owner: { id: ada.id, name: "Ada" },
    })
  })

  it("hides a private reader's work from everyone else", async () => {
    const { hers } = await seed()
    expect(await getVisibleWork(db, grace, hers)).toBeNull()
    expect(await getVisibleWork(db, null, hers)).toBeNull()
  })

  it("shows a public reader's work to anyone", async () => {
    const { open } = await seed()
    for (const viewer of [ada, grace, null]) {
      expect(await getVisibleWork(db, viewer, open)).toMatchObject({
        id: open,
        owner: { id: grace.id, name: "Grace" },
      })
    }
  })

  it("is null for a work that does not exist", async () => {
    expect(await getVisibleWork(db, ada, 999999)).toBeNull()
  })
})

describe("editing a work", () => {
  const typo = input({ title: "The Disposessed" })

  it("saves the details when no other work matches", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, typo, none)
    const changed = input({ isbn: "9780061054884" })
    expect(await editOwnWork(db, ada.id, workId, changed)).toBe(workId)
    expect(await getWork(db, workId)).toMatchObject(changed)
  })

  it("does not take the work for a match with itself", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const changed = input({ title: "the dispossessed", venue: "Harper" })
    expect(await editOwnWork(db, ada.id, workId, changed)).toBe(workId)
    expect(await getWork(db, workId)).toMatchObject(changed)
    expect(await db.select().from(works)).toHaveLength(1)
  })

  it("is null for a work that does not exist", async () => {
    await addWorkWithReading(db, ada.id, input(), none)
    expect(await editOwnWork(db, ada.id, 999999, input())).toBeNull()
    expect(await db.select().from(readings)).toHaveLength(1)
  })

  it("is null for another reader, and changes nothing", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, typo, none)
    await makePublic(db, ada.id)
    expect(await editOwnWork(db, grace.id, workId, input())).toBeNull()
    expect(await getWork(db, workId)).toMatchObject(typo)
  })

  it("folds the work into another of the reader's own that it now matches", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const other = await addWorkWithReading(db, ada.id, input(), none)
    const fixed = input({
      title: " the dispossessed ",
      creators: "URSULA K. LE GUIN",
    })
    expect(await editOwnWork(db, ada.id, mine.workId, fixed)).toBe(other.workId)
    expect(await getWork(db, mine.workId)).toBeNull()
    const kept = await getWork(db, other.workId)
    expect(kept).toMatchObject(input())
    expect(kept!.readings).toHaveLength(2)
    expect(await db.select().from(works)).toHaveLength(1)
  })

  it("does not fold it into another reader's matching work", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const theirs = await addWorkWithReading(db, grace.id, input(), none)
    expect(await editOwnWork(db, ada.id, mine.workId, input())).toBe(
      mine.workId
    )
    expect((await getWork(db, mine.workId))?.readings).toHaveLength(1)
    expect((await getWork(db, theirs.workId))?.readings).toHaveLength(1)
    expect(await db.select().from(works)).toHaveLength(2)
  })

  it("keeps the notes on a reading that moved", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const [reading] = (await getWork(db, mine.workId))!.readings
    await db.insert(notes).values({ readingId: reading.id, body: "Anarres" })
    const other = await addWorkWithReading(db, ada.id, input(), none)
    await editOwnWork(db, ada.id, mine.workId, input())
    const moved = (await getWork(db, other.workId))!.readings.find(
      (row) => row.id === reading.id
    )
    expect(moved).toBeDefined()
    expect(await db.select().from(notes)).toMatchObject([
      { readingId: reading.id, body: "Anarres" },
    ])
  })

  it("fills the other work's blanks and keeps what it had", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    const other = await addWorkWithReading(
      db,
      ada.id,
      input({ url: "https://example.com/other" }),
      none
    )
    const fixed = input({
      url: "https://example.com/mine",
      isbn: "9780061054884",
    })
    await editOwnWork(db, ada.id, mine.workId, fixed)
    expect(await getWork(db, other.workId)).toMatchObject({
      url: "https://example.com/other",
      isbn: "9780061054884",
    })
  })

  it("leaves a work of another kind or author alone", async () => {
    const mine = await addWorkWithReading(db, ada.id, typo, none)
    await addWorkWithReading(db, ada.id, input({ kind: "paper" }), none)
    await addWorkWithReading(db, ada.id, input({ creators: "Le Guin" }), none)
    expect(await editOwnWork(db, ada.id, mine.workId, input())).toBe(
      mine.workId
    )
    expect(await db.select().from(works)).toHaveLength(3)
  })
})

describe("readings", () => {
  it("can be added again for a re-read", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    const again = await addReading(db, ada.id, workId, {
      startedOn: null,
      finishedOn: "2026-12-03",
    })
    expect(again).toEqual(expect.any(Number))
    expect((await getWork(db, workId))?.readings).toHaveLength(2)
  })

  it("cannot be added to another reader's work", async () => {
    const { workId } = await addWorkWithReading(db, ada.id, input(), none)
    await makePublic(db, ada.id)
    expect(await addReading(db, grace.id, workId, none)).toBeNull()
    expect(await db.select().from(readings)).toHaveLength(1)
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
    await addReading(db, ada.id, workId, none)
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
