import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { emailTokens, entries, readers } from "./db/schema"
import {
  addReader,
  addUnconfirmedReader,
  entryInput,
  makePublic,
  resetDb,
  testDb,
} from "./db/testing"
import { createEmailToken, findEmailToken } from "./email-tokens"
import { addEntry, listEntries } from "./entries"
import { createPasswordToken, findPasswordToken } from "./password-tokens"
import {
  createReader,
  deleteReader,
  findLogin,
  findReaderByEmail,
  findReaderByName,
  findReaderEmail,
  findUnconfirmedLogin,
  getReaderPage,
  readerPath,
  setPublic,
  updatePassword,
} from "./readers"
import { createSession, readerForToken } from "./sessions"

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

  it("are not found by a name the database cannot hold", async () => {
    const ada = await addReader(db, "Ada")
    for (const name of ["\u0000", "Ada\u0000", "A\u0000da"]) {
      expect(await findReaderByName(db, name)).toBeNull()
      expect(await getReaderPage(db, ada, name)).toBeNull()
    }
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

  it("lose the link they were sent when their password changes", async () => {
    const ada = await addReader(db, "Ada", "old")
    const grace = await addReader(db, "Grace", "hers")
    await createEmailToken(db, ada.id, "ada@example.org")
    const graces = await createEmailToken(db, grace.id, "grace@example.org")
    await updatePassword(db, ada.id, "new")
    expect(await db.select().from(emailTokens)).toHaveLength(1)
    expect(await findEmailToken(db, graces)).not.toBeNull()
  })

  it("lose their reset link when their password changes", async () => {
    const ada = await addReader(db, "Ada", "old")
    const grace = await addReader(db, "Grace", "hers")
    const adas = await createPasswordToken(db, ada.id)
    const graces = await createPasswordToken(db, grace.id)
    await updatePassword(db, ada.id, "new")
    expect(await findPasswordToken(db, adas)).toBeNull()
    expect(await findPasswordToken(db, graces)).not.toBeNull()
  })

  it("are found by their address whatever its case or padding", async () => {
    const ada = await addReader(db, "Ada")
    await addReader(db, "Grace")
    for (const typed of ["ada@example.com", " ADA@Example.com "]) {
      expect(await findReaderByEmail(db, typed)).toEqual({
        id: ada.id,
        name: "Ada",
        email: "ada@example.com",
      })
    }
  })

  it("are not found by an address that is unknown, empty, or only waiting to be confirmed", async () => {
    await addReader(db, "Ada")
    const mary = await addUnconfirmedReader(db, "Mary")
    await createEmailToken(db, mary.id, "mary@example.com")
    for (const typed of [
      "mary@example.com",
      "nobody@example.com",
      "",
      "  ",
      "ada@example.com\u0000",
    ]) {
      expect(await findReaderByEmail(db, typed)).toBeNull()
    }
  })
})

describe("a sign-in", () => {
  it("finds the reader and their password hash by address, whatever its case", async () => {
    const ada = await addReader(db, "Ada", "hash")
    for (const typed of ["ada@example.com", " ADA@Example.com "]) {
      expect(await findLogin(db, typed)).toEqual({
        id: ada.id,
        name: "Ada",
        passwordHash: "hash",
      })
    }
  })

  it("finds nobody by a name, or by an address that is not confirmed", async () => {
    await addReader(db, "Ada")
    const mary = await addUnconfirmedReader(db, "Mary")
    await createEmailToken(db, mary.id, "mary@example.com")
    for (const typed of [
      "Ada",
      "",
      "mary@example.com",
      "ada@example.com\u0000",
    ]) {
      expect(await findLogin(db, typed)).toBeNull()
    }
  })
})

describe("the email step", () => {
  it("finds only a reader with no confirmed address, by name", async () => {
    await addReader(db, "Ada")
    const mary = await addUnconfirmedReader(db, "Mary", "hash")
    expect(await findUnconfirmedLogin(db, " mary ")).toEqual({
      id: mary.id,
      name: "Mary",
      passwordHash: "hash",
    })
    for (const typed of ["Ada", "", "nobody", "Mary\u0000"]) {
      expect(await findUnconfirmedLogin(db, typed)).toBeNull()
    }
  })
})

describe("a reader's address", () => {
  it("is theirs to look up", async () => {
    const ada = await addReader(db, "Ada")
    const mary = await addUnconfirmedReader(db, "Mary")
    expect(await findReaderEmail(db, ada.id)).toBe("ada@example.com")
    expect(await findReaderEmail(db, mary.id)).toBeNull()
    expect(await findReaderEmail(db, 999)).toBeNull()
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

describe("a reader's visibility", () => {
  it("is switched on and off for that reader only", async () => {
    const ada = await addReader(db, "Ada")
    await addReader(db, "Grace")
    await setPublic(db, ada.id, true)
    expect((await findReaderByName(db, "Ada"))?.isPublic).toBe(true)
    expect((await findReaderByName(db, "Grace"))?.isPublic).toBe(false)
    await setPublic(db, ada.id, false)
    expect((await findReaderByName(db, "Ada"))?.isPublic).toBe(false)
  })
})

describe("deleting a reader", () => {
  async function withLog(name: string) {
    const reader = await addReader(db, name)
    await addEntry(db, reader.id, entryInput({ notes: `a note by ${name}` }))
    const { token } = await createSession(db, reader.id)
    return { ...reader, token }
  }

  it("removes their entries and sessions with them", async () => {
    const ada = await withLog("Ada")
    const grace = await withLog("Grace")
    expect(await deleteReader(db, ada.id)).toBe(true)
    expect(await findReaderByName(db, "Ada")).toBeNull()
    expect(await listEntries(db, ada.id)).toEqual([])
    expect(await readerForToken(db, ada.token)).toBeNull()
    expect((await db.select().from(entries)).map((row) => row.notes)).toEqual([
      "a note by Grace",
    ])
    expect(await readerForToken(db, grace.token)).toMatchObject({
      name: "Grace",
    })
    expect(await db.select().from(readers)).toHaveLength(1)
  })

  it("is false for a reader who is not there", async () => {
    const ada = await withLog("Ada")
    expect(await deleteReader(db, 999999)).toBe(false)
    expect(await deleteReader(db, ada.id)).toBe(true)
    expect(await deleteReader(db, ada.id)).toBe(false)
  })
})
