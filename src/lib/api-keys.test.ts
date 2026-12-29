import { createHash } from "node:crypto"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createApiKey,
  deleteApiKey,
  listApiKeys,
  readerForApiKey,
} from "./api-keys"
import { apiKeys } from "./db/schema"
import { addReader, addUnconfirmedReader, resetDb, testDb } from "./db/testing"
import { createPasswordToken, resetPassword } from "./password-tokens"
import { deleteReader, type Reader, updatePassword } from "./readers"

const db = testDb()
const now = new Date("2026-12-29T12:00:00Z")
const input = { name: "Phone", canWrite: false }
let ada: Reader
let grace: Reader

beforeEach(async () => {
  await resetDb(db)
  ada = await addReader(db, "Ada")
  grace = await addReader(db, "Grace")
})
afterAll(() => db.$client.end())

describe("an API key", () => {
  it("names its reader and what it may do", async () => {
    const read = await createApiKey(db, ada.id, input)
    const write = await createApiKey(db, grace.id, {
      name: "Importer",
      canWrite: true,
    })
    expect(await readerForApiKey(db, read, now)).toEqual({
      reader: { id: ada.id, name: "Ada" },
      canWrite: false,
    })
    expect(await readerForApiKey(db, write, now)).toEqual({
      reader: { id: grace.id, name: "Grace" },
      canWrite: true,
    })
  })

  it("is recognizable, new each time, and stored only as a digest", async () => {
    const key = await createApiKey(db, ada.id, input)
    expect(key).toMatch(/^reading_[A-Za-z0-9_-]{43}$/)
    expect(await createApiKey(db, ada.id, input)).not.toBe(key)
    const [row] = await db.select().from(apiKeys)
    expect(row.tokenHash).toBe(createHash("sha256").update(key).digest("hex"))
    expect(JSON.stringify(row)).not.toContain(key)
  })

  it.each(["", "reading_", "garbage", "\u0000", "x".repeat(5000)])(
    "is not %j",
    async (key) => {
      await createApiKey(db, ada.id, input)
      expect(await readerForApiKey(db, key, now)).toBeNull()
    }
  )

  it("does not count for a reader without an address", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const key = await createApiKey(db, mary.id, input)
    expect(await readerForApiKey(db, key, now)).toBeNull()
  })

  it("remembers when it was last used, to the minute", async () => {
    const key = await createApiKey(db, ada.id, input)
    const lastUsed = async () => (await listApiKeys(db, ada.id))[0].lastUsedAt
    expect(await lastUsed()).toBeNull()
    await readerForApiKey(db, key, now)
    expect(await lastUsed()).toEqual(now)
    await readerForApiKey(db, key, new Date(now.getTime() + 59_000))
    expect(await lastUsed()).toEqual(now)
    const later = new Date(now.getTime() + 61_000)
    await readerForApiKey(db, key, later)
    expect(await lastUsed()).toEqual(later)
  })
})

describe("a reader's API keys", () => {
  it("are listed newest first, without the key", async () => {
    await createApiKey(db, ada.id, input)
    await createApiKey(db, ada.id, { name: "Importer", canWrite: true })
    await createApiKey(db, grace.id, { name: "Hers", canWrite: true })
    const keys = await listApiKeys(db, ada.id)
    expect(keys).toMatchObject([
      { name: "Importer", canWrite: true, lastUsedAt: null },
      { name: "Phone", canWrite: false, lastUsedAt: null },
    ])
    expect(keys[0]).not.toHaveProperty("tokenHash")
  })

  it("stop working once revoked, and only their reader revokes them", async () => {
    const key = await createApiKey(db, ada.id, input)
    const [{ id }] = await listApiKeys(db, ada.id)
    expect(await deleteApiKey(db, grace.id, id)).toBe(false)
    expect(await readerForApiKey(db, key, now)).not.toBeNull()
    expect(await deleteApiKey(db, ada.id, id)).toBe(true)
    expect(await readerForApiKey(db, key, now)).toBeNull()
  })

  it("all go when a forgotten password is reset, and nobody else's do", async () => {
    const key = await createApiKey(db, ada.id, input)
    const hers = await createApiKey(db, grace.id, input)
    const link = await createPasswordToken(db, ada.id)
    await resetPassword(db, link, "new hash")
    expect(await readerForApiKey(db, key, now)).toBeNull()
    expect(await readerForApiKey(db, hers, now)).not.toBeNull()
  })

  it("survive an ordinary password change", async () => {
    const key = await createApiKey(db, ada.id, input)
    await updatePassword(db, ada.id, "new hash")
    expect(await readerForApiKey(db, key, now)).not.toBeNull()
  })

  it("go with their reader", async () => {
    await createApiKey(db, ada.id, input)
    await deleteReader(db, ada.id)
    expect(await db.select().from(apiKeys)).toEqual([])
  })
})
