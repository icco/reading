import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { notes } from "./db/schema"
import { addReader, makePublic, resetDb, testDb } from "./db/testing"
import { addNote, deleteNote, listNotes, updateNote } from "./notes"
import type { Reader } from "./readers"
import type { WorkInput } from "./validation"
import { addReading, addWorkWithReading, deleteReading, getWork } from "./works"

const db = testDb()
const none = { startedOn: null, finishedOn: null }
const book: WorkInput = {
  kind: "book",
  title: "The Dispossessed",
  creators: "Ursula K. Le Guin",
  url: null,
  isbn: null,
  venue: null,
  doi: null,
  fandom: null,
  wordCount: null,
}

let ada: Reader
let grace: Reader
let workId: number
let adasReading: number

beforeEach(async () => {
  await resetDb(db)
  ada = await addReader(db, "Ada")
  grace = await addReader(db, "Grace")
  workId = (await addWorkWithReading(db, ada.id, book, none)).workId
  adasReading = (await getWork(db, workId))!.readings[0].id
})
afterAll(() => db.$client.end())

describe("notes", () => {
  it("are listed only for their author", async () => {
    const id = await addNote(db, ada.id, adasReading, "Anarres is cold.")
    expect(await listNotes(db, ada, workId)).toEqual([
      {
        id,
        readingId: adasReading,
        body: "Anarres is cold.",
        createdAt: expect.any(Date),
      },
    ])
    expect(await listNotes(db, grace, workId)).toEqual([])
    await makePublic(db, ada.id)
    expect(await listNotes(db, grace, workId)).toEqual([])
  })

  it("are listed oldest first", async () => {
    await addNote(db, ada.id, adasReading, "first")
    await addNote(db, ada.id, adasReading, "second")
    const bodies = (await listNotes(db, ada, workId)).map((note) => note.body)
    expect(bodies).toEqual(["first", "second"])
  })

  it("are listed for one work at a time", async () => {
    await addNote(db, ada.id, adasReading, "Anarres is cold.")
    const other = await addWorkWithReading(
      db,
      grace.id,
      { ...book, title: "Piranesi" },
      none
    )
    expect(await listNotes(db, ada, other.workId)).toEqual([])
    expect(await listNotes(db, ada, 999999)).toEqual([])
  })

  it("are not listed for someone who is not a reader", async () => {
    await addNote(db, ada.id, adasReading, "Anarres is cold.")
    const mallory = { id: 999999, name: "Mallory" }
    expect(await listNotes(db, mallory, workId)).toEqual([])
  })

  it("cannot be added to another reader's reading", async () => {
    expect(await addNote(db, grace.id, adasReading, "mine now")).toBeNull()
    expect(await addNote(db, grace.id, 999999, "nowhere")).toBeNull()
    expect(await db.select().from(notes)).toEqual([])
  })

  it("stay with each reader's own work of the same title", async () => {
    const hers = await addWorkWithReading(db, grace.id, book, none)
    const gracesReading = (await getWork(db, hers.workId))!.readings[0].id
    await addNote(db, ada.id, adasReading, "from Ada")
    await addNote(db, grace.id, gracesReading, "from Grace")
    const mine = await listNotes(db, ada, workId)
    expect(mine.map((note) => note.body)).toEqual(["from Ada"])
    const theirs = await listNotes(db, grace, hers.workId)
    expect(theirs.map((note) => note.body)).toEqual(["from Grace"])
    expect(await listNotes(db, ada, hers.workId)).toEqual([])
  })

  it("can be changed by their author", async () => {
    const id = await addNote(db, ada.id, adasReading, "Anarres is cold.")
    expect(await updateNote(db, ada.id, id!, "Anarres is dry.")).toBe(true)
    expect((await listNotes(db, ada, workId))[0].body).toBe("Anarres is dry.")
  })

  it("cannot be changed by another reader", async () => {
    const id = await addNote(db, ada.id, adasReading, "Anarres is cold.")
    expect(await updateNote(db, grace.id, id!, "defaced")).toBe(false)
    expect(await updateNote(db, ada.id, 999999, "nothing")).toBe(false)
    expect((await listNotes(db, ada, workId))[0].body).toBe("Anarres is cold.")
  })

  it("can be deleted by their author only", async () => {
    const id = await addNote(db, ada.id, adasReading, "Anarres is cold.")
    expect(await deleteNote(db, grace.id, id!)).toBe(false)
    expect(await listNotes(db, ada, workId)).toHaveLength(1)
    expect(await deleteNote(db, ada.id, id!)).toBe(true)
    expect(await listNotes(db, ada, workId)).toEqual([])
    expect(await deleteNote(db, ada.id, id!)).toBe(false)
  })

  it("go when their reading is deleted", async () => {
    await addReading(db, ada.id, workId, none)
    await addNote(db, ada.id, adasReading, "Anarres is cold.")
    await deleteReading(db, ada.id, adasReading)
    expect(await db.select().from(notes)).toEqual([])
  })
})
