import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { migrateOrExit } from "./boot"
import { createDb, migrate } from "./client"
import { entries, readers } from "./schema"
import { addReader, resetDb, testDb } from "./testing"

const db = testDb()

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

function addEntry(readerId: number) {
  return db
    .insert(entries)
    .values({ title: "The Dispossessed", readerId, finishedOn: "2026-12-03" })
    .returning()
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
    const [entry] = await addEntry(ada.id)
    expect(entry.finishedOn).toBe("2026-12-03")
    expect(entry.startedOn).toBeNull()
  })

  it("starts an entry with no author and no notes", async () => {
    const ada = await addReader(db, "Ada")
    const [entry] = await addEntry(ada.id)
    expect(entry).toMatchObject({ creators: "", notes: "" })
  })

  it("removes a reader's entries with the reader", async () => {
    const ada = await addReader(db, "Ada")
    await addEntry(ada.id)
    await db.delete(readers).where(eq(readers.id, ada.id))
    expect(await db.select().from(entries)).toEqual([])
  })

  it("starts a new reader private", async () => {
    const ada = await addReader(db, "Ada")
    const [row] = await db.select().from(readers).where(eq(readers.id, ada.id))
    expect(row.isPublic).toBe(false)
  })
})
