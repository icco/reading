import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { addReader, entryInput, resetDb, testDb } from "./db/testing"
import {
  addEntry,
  changeEntry,
  deleteEntry,
  findOwnEntry,
  listEntries,
  listOwnEntries,
  updateEntry,
} from "./entries"
import type { Reader } from "./readers"
import type { EntryInput } from "./validation"

const db = testDb()
let ada: Reader
let grace: Reader

beforeEach(async () => {
  await resetDb(db)
  ada = await addReader(db, "Ada")
  grace = await addReader(db, "Grace")
})
afterAll(() => db.$client.end())

describe("adding an entry", () => {
  it("stores everything that was given", async () => {
    const input = entryInput({
      url: "https://example.com",
      isbn: "9780061054884",
      startedOn: "2026-11-20",
      finishedOn: "2026-12-03",
      notes: "Anarres",
    })
    const id = await addEntry(db, ada.id, input)
    expect(await listOwnEntries(db, ada.id)).toEqual([{ ...input, id }])
  })

  it("makes a new entry every time, also for the same title and author", async () => {
    const first = await addEntry(db, ada.id, entryInput())
    const second = await addEntry(db, ada.id, entryInput())
    expect(second).not.toBe(first)
    expect(await listEntries(db, ada.id)).toHaveLength(2)
  })
})

describe("a reader's log", () => {
  async function seed() {
    await addEntry(db, ada.id, entryInput({ finishedOn: "2026-03-05" }))
    await addEntry(db, ada.id, entryInput({ title: "Unfinished" }))
    await addEntry(
      db,
      ada.id,
      entryInput({ title: "A Fic", finishedOn: "2025-12-31" })
    )
    await addEntry(
      db,
      ada.id,
      entryInput({ title: "Piranesi", finishedOn: "2026-03-05" })
    )
    await addEntry(db, grace.id, entryInput({ title: "Hers" }))
  }

  it("lists unfinished entries first, then the newest finish", async () => {
    await seed()
    const log = await listEntries(db, ada.id)
    expect(log.map((row) => [row.title, row.finishedOn])).toEqual([
      ["Unfinished", null],
      ["Piranesi", "2026-03-05"],
      ["The Dispossessed", "2026-03-05"],
      ["A Fic", "2025-12-31"],
    ])
  })

  it("holds only that reader's entries", async () => {
    await seed()
    const log = await listOwnEntries(db, grace.id)
    expect(log.map((row) => row.title)).toEqual(["Hers"])
  })

  it("is empty for a reader with no entries", async () => {
    expect(await listEntries(db, ada.id)).toEqual([])
    expect(await listOwnEntries(db, ada.id)).toEqual([])
  })

  it("carries no private notes in the list anyone may see", async () => {
    await addEntry(db, ada.id, entryInput({ notes: "Anarres" }))
    const [row] = await listEntries(db, ada.id)
    expect(row).not.toHaveProperty("notes")
    expect(row.publicNotes).toBe("")
    expect(JSON.stringify(row)).not.toContain("Anarres")
  })

  it("carries the notes their reader made public, until made private again", async () => {
    const note = entryInput({ notes: "Anarres", notesPublic: true })
    const id = await addEntry(db, ada.id, note)
    const [shown] = await listEntries(db, ada.id)
    expect(shown.publicNotes).toBe("Anarres")
    await updateEntry(db, ada.id, id, { ...note, notesPublic: false })
    const [hidden] = await listEntries(db, ada.id)
    expect(JSON.stringify(hidden)).not.toContain("Anarres")
  })
})

describe("editing an entry", () => {
  const changed = entryInput({
    title: "Piranesi",
    isbn: "9780061054884",
    startedOn: "2025-05-20",
    finishedOn: "2025-06-01",
    notes: "The House",
  })

  it("saves every field, and touches no other entry", async () => {
    const mine = await addEntry(db, ada.id, entryInput())
    const other = await addEntry(db, ada.id, entryInput())
    expect(await updateEntry(db, ada.id, mine, changed)).toBe(true)
    expect(await listOwnEntries(db, ada.id)).toEqual([
      { ...entryInput(), id: other },
      { ...changed, id: mine },
    ])
  })

  it("is refused for another reader, and changes nothing", async () => {
    const mine = await addEntry(db, ada.id, entryInput())
    expect(await updateEntry(db, grace.id, mine, changed)).toBe(false)
    expect(await listOwnEntries(db, ada.id)).toEqual([
      { ...entryInput(), id: mine },
    ])
  })

  it("is refused for an entry that does not exist", async () => {
    expect(await updateEntry(db, ada.id, 999999, changed)).toBe(false)
  })
})

describe("changing part of an entry", () => {
  it("hands over the stored entry and saves what comes back", async () => {
    const id = await addEntry(db, ada.id, entryInput({ notes: "Anarres" }))
    const answer = await changeEntry(db, ada.id, id, (stored) => {
      expect(stored).toEqual({ ...entryInput({ notes: "Anarres" }), id })
      return { ok: true, value: entryInput({ title: "Piranesi" }) }
    })
    const saved = { ...entryInput({ title: "Piranesi" }), id }
    expect(answer).toEqual({ ok: true, value: saved })
    expect(await findOwnEntry(db, ada.id, id)).toEqual(saved)
  })

  it("saves nothing when the change is refused", async () => {
    const id = await addEntry(db, ada.id, entryInput())
    const refusal = { ok: false as const, error: "No." }
    expect(await changeEntry(db, ada.id, id, () => refusal)).toEqual(refusal)
    expect(await findOwnEntry(db, ada.id, id)).toEqual({ ...entryInput(), id })
  })

  it("loses neither of two changes made at once", async () => {
    const id = await addEntry(db, ada.id, entryInput())
    const set = (fields: Partial<EntryInput>) =>
      changeEntry(db, ada.id, id, ({ title, notes }) => ({
        ok: true,
        value: entryInput({ title, notes, ...fields }),
      }))
    await Promise.all([set({ title: "Piranesi" }), set({ notes: "Vast" })])
    expect(await findOwnEntry(db, ada.id, id)).toMatchObject({
      title: "Piranesi",
      notes: "Vast",
    })
  })

  it("finds nothing for another reader or a missing entry", async () => {
    const id = await addEntry(db, ada.id, entryInput())
    const never = () => {
      throw new Error("asked for a change to an entry that is not theirs")
    }
    expect(await changeEntry(db, grace.id, id, never)).toBeNull()
    expect(await changeEntry(db, ada.id, 999999, never)).toBeNull()
    expect(await findOwnEntry(db, grace.id, id)).toBeNull()
    expect(await findOwnEntry(db, ada.id, 999999)).toBeNull()
  })
})

describe("deleting an entry", () => {
  it("removes it, and no other entry", async () => {
    const mine = await addEntry(db, ada.id, entryInput())
    const other = await addEntry(db, ada.id, entryInput())
    expect(await deleteEntry(db, ada.id, mine)).toBe(true)
    expect(await listEntries(db, ada.id)).toMatchObject([{ id: other }])
  })

  it("is refused for another reader and for one that does not exist", async () => {
    const mine = await addEntry(db, ada.id, entryInput())
    expect(await deleteEntry(db, grace.id, mine)).toBe(false)
    expect(await deleteEntry(db, ada.id, 999999)).toBe(false)
    expect(await listEntries(db, ada.id)).toHaveLength(1)
  })
})
