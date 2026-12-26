import { createHash } from "node:crypto"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { emailTokens, readers } from "./db/schema"
import { addReader, addUnconfirmedReader, resetDb, testDb } from "./db/testing"
import {
  confirmEmail,
  createEmailToken,
  deleteEmailToken,
  EMAIL_LINK_HOURS,
  findEmailToken,
  releaseStaleName,
} from "./email-tokens"
import { createPasswordToken, findPasswordToken } from "./password-tokens"
import { deleteReader, findReaderEmail } from "./readers"
import { addWorkWithReading } from "./works"

const db = testDb()
const HOUR = 3_600_000
const now = new Date("2026-12-26T12:00:00Z")
const expired = new Date(now.getTime() + 24 * HOUR)

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

function addKindred(readerId: number) {
  return addWorkWithReading(
    db,
    readerId,
    {
      kind: "book",
      title: "Kindred",
      creators: "",
      url: null,
      isbn: null,
      venue: null,
      doi: null,
      fandom: null,
      wordCount: null,
    },
    { startedOn: null, finishedOn: null }
  )
}

function names() {
  return db
    .select({ name: readers.name })
    .from(readers)
    .then((rows) => rows.map((row) => row.name).sort())
}

describe("a link", () => {
  it("is 43 characters and only its hash is stored", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const token = await createEmailToken(db, mary.id, "mary@example.com", now)
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(EMAIL_LINK_HOURS).toBe(24)
    const rows = await db.select().from(emailTokens)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      readerId: mary.id,
      email: "mary@example.com",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: expired,
    })
  })

  it("replaces the reader's earlier one", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const first = await createEmailToken(db, mary.id, "mary@example.org", now)
    const second = await createEmailToken(db, mary.id, "mary@example.com", now)
    expect(await findEmailToken(db, first, now)).toBeNull()
    expect(await findEmailToken(db, second, now)).toEqual({
      readerId: mary.id,
      name: "Mary",
      email: "mary@example.com",
    })
    expect(await db.select().from(emailTokens)).toHaveLength(1)
  })

  it("leaves another reader's link alone", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const joan = await addUnconfirmedReader(db, "Joan")
    const hers = await createEmailToken(db, mary.id, "mary@example.com", now)
    await createEmailToken(db, joan.id, "joan@example.com", now)
    expect(await findEmailToken(db, hers, now)).not.toBeNull()
  })

  it("is not found when unknown, empty, too long or 24 hours old", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const token = await createEmailToken(db, mary.id, "mary@example.com", now)
    expect(await findEmailToken(db, "nope", now)).toBeNull()
    expect(await findEmailToken(db, "", now)).toBeNull()
    expect(await findEmailToken(db, "a".repeat(129), now)).toBeNull()
    expect(await findEmailToken(db, "a\u0000b", now)).toBeNull()
    expect(
      await findEmailToken(db, token, new Date(expired.getTime() - 1))
    ).not.toBeNull()
    expect(await findEmailToken(db, token, expired)).toBeNull()
    expect(await confirmEmail(db, token, expired)).toEqual({
      ok: false,
      reason: "invalid",
    })
    expect(await findReaderEmail(db, mary.id)).toBeNull()
  })
})

describe("a link that was never sent", () => {
  it("is withdrawn, and another reader's link stays", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const joan = await addUnconfirmedReader(db, "Joan")
    const marys = await createEmailToken(db, mary.id, "mary@example.com", now)
    const joans = await createEmailToken(db, joan.id, "joan@example.com", now)
    await deleteEmailToken(db, marys)
    expect(await findEmailToken(db, marys, now)).toBeNull()
    expect(await findEmailToken(db, joans, now)).not.toBeNull()
    await deleteEmailToken(db, "no such link")
    await deleteEmailToken(db, "")
    expect(await db.select().from(emailTokens)).toHaveLength(1)
  })
})

describe("confirming", () => {
  it("sets the address and removes the reader's links", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const token = await createEmailToken(db, mary.id, "Mary@Example.com", now)
    expect(await confirmEmail(db, token, now)).toEqual({
      ok: true,
      reader: { id: mary.id, name: "Mary" },
    })
    expect(await findReaderEmail(db, mary.id)).toBe("Mary@Example.com")
    expect(await db.select().from(emailTokens)).toHaveLength(0)
    expect(await confirmEmail(db, token, now)).toEqual({
      ok: false,
      reason: "invalid",
    })
  })

  it("removes the reader's reset link, which was mailed to the address before", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    const adas = await createPasswordToken(db, ada.id, now)
    const graces = await createPasswordToken(db, grace.id, now)
    const token = await createEmailToken(db, ada.id, "ada@example.org", now)
    await confirmEmail(db, token, now)
    expect(await findPasswordToken(db, adas, now)).toBeNull()
    expect(await findPasswordToken(db, graces, now)).not.toBeNull()
  })

  it("replaces an address the reader already had", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    const token = await createEmailToken(db, ada.id, "ada@example.org", now)
    expect((await confirmEmail(db, token, now)).ok).toBe(true)
    expect(await findReaderEmail(db, ada.id)).toBe("ada@example.org")
    expect(await findReaderEmail(db, grace.id)).toBe("grace@example.com")
  })

  it("keeps one address to one account, whatever its case", async () => {
    await addReader(db, "Ada")
    const mary = await addUnconfirmedReader(db, "Mary")
    const token = await createEmailToken(db, mary.id, "ADA@Example.com", now)
    expect(await confirmEmail(db, token, now)).toEqual({
      ok: false,
      reason: "taken",
    })
    expect(await findReaderEmail(db, mary.id)).toBeNull()
    expect(await findEmailToken(db, token, now)).not.toBeNull()
  })

  it("lets a reader confirm the address they already have", async () => {
    const ada = await addReader(db, "Ada")
    const token = await createEmailToken(db, ada.id, "ADA@example.com", now)
    expect((await confirmEmail(db, token, now)).ok).toBe(true)
    expect(await findReaderEmail(db, ada.id)).toBe("ADA@example.com")
  })

  it("lets one of two accounts win an address confirmed at once", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const joan = await addUnconfirmedReader(db, "Joan")
    const hers = await createEmailToken(db, mary.id, "both@example.com", now)
    const theirs = await createEmailToken(db, joan.id, "Both@example.com", now)
    const results = await Promise.all([
      confirmEmail(db, hers, now),
      confirmEmail(db, theirs, now),
    ])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, reason: "taken" },
    ])
  })

  it("lets one of two presses of the same link win", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const token = await createEmailToken(db, mary.id, "mary@example.com", now)
    const results = await Promise.all([
      confirmEmail(db, token, now),
      confirmEmail(db, token, now),
    ])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, reason: "invalid" },
    ])
    expect(await findReaderEmail(db, mary.id)).toBe("mary@example.com")
  })
})

describe("a name", () => {
  it("is released when its sign-up was never confirmed", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    await addReader(db, "Ada")
    await createEmailToken(db, mary.id, "mary@example.com", now)
    expect(await releaseStaleName(db, " mARY ", expired)).toBe(true)
    expect(await names()).toEqual(["Ada"])
    expect(await db.select().from(emailTokens)).toHaveLength(0)
  })

  it("is kept while its link still works", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    await createEmailToken(db, mary.id, "mary@example.com", now)
    const justBefore = new Date(expired.getTime() - 1)
    expect(await releaseStaleName(db, "Mary", justBefore)).toBe(false)
    expect(await names()).toEqual(["Mary"])
  })

  it("is kept when its reader has an address", async () => {
    const ada = await addReader(db, "Ada")
    await createEmailToken(db, ada.id, "ada@example.org", now)
    expect(await releaseStaleName(db, "Ada", expired)).toBe(false)
    expect(await names()).toEqual(["Ada"])
  })

  it("is kept when its reader never asked for a link", async () => {
    await addUnconfirmedReader(db, "Mary")
    expect(await releaseStaleName(db, "Mary", expired)).toBe(false)
    expect(await names()).toEqual(["Mary"])
  })

  it("is kept when its reader owns a work", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    await addKindred(mary.id)
    await createEmailToken(db, mary.id, "mary@example.com", now)
    expect(await releaseStaleName(db, "Mary", expired)).toBe(false)
    expect(await names()).toEqual(["Mary"])
  })

  it("is not released for a name nobody has or cannot have", async () => {
    expect(await releaseStaleName(db, "Nobody", expired)).toBe(false)
    expect(await releaseStaleName(db, "a\u0000b", expired)).toBe(false)
  })
})

describe("a reader's links", () => {
  it("go with the reader", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    await createEmailToken(db, mary.id, "mary@example.com", now)
    await deleteReader(db, mary.id)
    expect(await db.select().from(emailTokens)).toHaveLength(0)
  })
})
