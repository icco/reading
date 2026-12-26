import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { readers } from "./db/schema"
import { addReader, makePublic, resetDb, testDb } from "./db/testing"
import {
  createReader,
  findReaderByName,
  getReaderPage,
  readerPath,
  updatePassword,
} from "./readers"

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
      isPublic: false,
    })
  })

  it("are not found by an unknown or empty name", async () => {
    await addReader(db, "Ada")
    expect(await findReaderByName(db, "Grace")).toBeNull()
    expect(await findReaderByName(db, "")).toBeNull()
    expect(await findReaderByName(db, "%")).toBeNull()
  })

  it("have an address in lower case that is safe in a link", () => {
    expect(readerPath("Ada")).toBe("/readers/ada")
    expect(readerPath("ada-l_1")).toBe("/readers/ada-l_1")
    expect(readerPath("Ada Lovelace")).toBe("/readers/ada%20lovelace")
    expect(readerPath("a/b?c#d")).toBe("/readers/a%2Fb%3Fc%23d")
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

describe("a reader's page", () => {
  it("is found whatever the case of the name", async () => {
    const ada = await addReader(db, "Ada")
    const page = { id: ada.id, name: "Ada", isPublic: false, own: true }
    expect(await getReaderPage(db, ada, "ada")).toEqual(page)
    expect(await getReaderPage(db, ada, "ADA")).toEqual(page)
  })

  it("is hidden while private from everyone but its reader", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    expect(await getReaderPage(db, null, "Ada")).toBeNull()
    expect(await getReaderPage(db, grace, "Ada")).toBeNull()
    expect(await getReaderPage(db, ada, "Ada")).toMatchObject({ own: true })
  })

  it("is shown to anyone once public", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    await makePublic(db, ada.id)
    const page = { id: ada.id, name: "Ada", isPublic: true, own: false }
    expect(await getReaderPage(db, null, "ada")).toEqual(page)
    expect(await getReaderPage(db, grace, "ada")).toEqual(page)
    expect(await getReaderPage(db, ada, "ada")).toEqual({ ...page, own: true })
  })

  it("is null for a name nobody has", async () => {
    const ada = await addReader(db, "Ada")
    expect(await getReaderPage(db, ada, "Grace")).toBeNull()
    expect(await getReaderPage(db, null, "")).toBeNull()
    expect(await getReaderPage(db, null, "%")).toBeNull()
  })
})

describe("creating a reader", () => {
  it("stores the name as typed, with a private log", async () => {
    const ada = await createReader(db, "Ada", "hash-a")
    expect(ada).toEqual({ id: expect.any(Number), name: "Ada" })
    expect(await findReaderByName(db, "ada")).toEqual({
      id: ada!.id,
      name: "Ada",
      passwordHash: "hash-a",
      isPublic: false,
    })
  })

  it("refuses a name that is taken, whatever its case", async () => {
    await createReader(db, "Ada", "hash-a")
    expect(await createReader(db, "ada", "hash-b")).toBeNull()
    expect(await createReader(db, "ADA", "hash-c")).toBeNull()
    const rows = await db.select().from(readers)
    expect(rows.map((row) => [row.name, row.passwordHash])).toEqual([
      ["Ada", "hash-a"],
    ])
  })

  it("gives the name to one of two sign-ups made at once", async () => {
    const made = await Promise.all(
      ["Ada", "ada", "ADA", "aDa"].map((name) =>
        createReader(db, name, `hash-${name}`)
      )
    )
    expect(made.filter((reader) => reader !== null)).toHaveLength(1)
    expect(await db.select().from(readers)).toHaveLength(1)
  })
})
