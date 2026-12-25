import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { addReader, resetDb, testDb } from "./db/testing"
import { findReaderByName, listReaders, updatePassword } from "./readers"

const db = testDb()

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

describe("readers", () => {
  it("are found by name whatever its case or padding", async () => {
    const ada = await addReader(db, "Ada", "hash-a")
    expect(await findReaderByName(db, "  aDA ")).toEqual({
      id: ada.id,
      name: "Ada",
      passwordHash: "hash-a",
    })
  })

  it("are not found by an unknown or empty name", async () => {
    await addReader(db, "Ada")
    expect(await findReaderByName(db, "Grace")).toBeNull()
    expect(await findReaderByName(db, "")).toBeNull()
    expect(await findReaderByName(db, "%")).toBeNull()
  })

  it("are listed by name without their password hashes", async () => {
    const grace = await addReader(db, "Grace")
    const ada = await addReader(db, "Ada")
    expect(await listReaders(db)).toEqual([
      { id: ada.id, name: "Ada" },
      { id: grace.id, name: "Grace" },
    ])
  })

  it("get a new password hash", async () => {
    const ada = await addReader(db, "Ada", "old")
    const grace = await addReader(db, "Grace", "hers")
    await updatePassword(db, ada.id, "new")
    expect((await findReaderByName(db, "Ada"))?.passwordHash).toBe("new")
    expect((await findReaderByName(db, "Grace"))?.passwordHash).toBe("hers")
    expect(grace.name).toBe("Grace")
  })
})
