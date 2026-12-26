import { createHash } from "node:crypto"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { sessions } from "./db/schema"
import { addReader, addUnconfirmedReader, resetDb, testDb } from "./db/testing"
import { confirmEmail, createEmailToken } from "./email-tokens"
import {
  createSession,
  deleteOtherSessions,
  deleteSession,
  readerForToken,
  SESSION_DAYS,
} from "./sessions"

const db = testDb()
const DAY = 86_400_000
const now = new Date("2026-12-25T12:00:00Z")

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

describe("sessions", () => {
  it("last ninety days", async () => {
    const ada = await addReader(db, "Ada")
    const session = await createSession(db, ada.id, now)
    expect(SESSION_DAYS).toBe(90)
    expect(session.expiresAt).toEqual(new Date(now.getTime() + 90 * DAY))
  })

  it("store a digest of the token, never the token", async () => {
    const ada = await addReader(db, "Ada")
    const { token } = await createSession(db, ada.id, now)
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const [row] = await db.select().from(sessions)
    expect(row.tokenHash).toBe(createHash("sha256").update(token).digest("hex"))
  })

  it("use a different token each time", async () => {
    const ada = await addReader(db, "Ada")
    const one = await createSession(db, ada.id, now)
    const two = await createSession(db, ada.id, now)
    expect(one.token).not.toBe(two.token)
  })

  it("identify their reader", async () => {
    const ada = await addReader(db, "Ada")
    const { token } = await createSession(db, ada.id, now)
    expect(await readerForToken(db, token, now)).toEqual({
      id: ada.id,
      name: "Ada",
    })
  })

  it.each(["", "garbage", "x".repeat(5000), "%", "\u0000"])(
    "identify nobody for the token %j",
    async (token) => {
      const ada = await addReader(db, "Ada")
      await createSession(db, ada.id, now)
      expect(await readerForToken(db, token, now)).toBeNull()
    }
  )

  it("end at their expiry", async () => {
    const ada = await addReader(db, "Ada")
    const { token, expiresAt } = await createSession(db, ada.id, now)
    const before = new Date(expiresAt.getTime() - 1)
    expect(await readerForToken(db, token, before)).not.toBeNull()
    expect(await readerForToken(db, token, expiresAt)).toBeNull()
  })

  it("clear out expired sessions when a new one starts", async () => {
    const ada = await addReader(db, "Ada")
    await createSession(db, ada.id, new Date(now.getTime() - 91 * DAY))
    await createSession(db, ada.id, now)
    expect(await db.select().from(sessions)).toHaveLength(1)
  })

  it("do not count for a reader without an address", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const { token } = await createSession(db, mary.id, now)
    expect(await readerForToken(db, token, now)).toBeNull()
    const link = await createEmailToken(db, mary.id, "mary@example.com", now)
    await confirmEmail(db, link, now)
    expect(await readerForToken(db, token, now)).toEqual({
      id: mary.id,
      name: "Mary",
    })
  })

  it("can be ended one at a time", async () => {
    const ada = await addReader(db, "Ada")
    const one = await createSession(db, ada.id, now)
    const two = await createSession(db, ada.id, now)
    await deleteSession(db, one.token)
    expect(await readerForToken(db, one.token, now)).toBeNull()
    expect(await readerForToken(db, two.token, now)).not.toBeNull()
  })

  it("can be ended everywhere else for one reader", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    const kept = await createSession(db, ada.id, now)
    const other = await createSession(db, ada.id, now)
    const hers = await createSession(db, grace.id, now)
    await deleteOtherSessions(db, ada.id, kept.token)
    expect(await readerForToken(db, kept.token, now)).not.toBeNull()
    expect(await readerForToken(db, other.token, now)).toBeNull()
    expect(await readerForToken(db, hers.token, now)).not.toBeNull()
  })
})
