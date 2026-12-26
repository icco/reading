import { createHash } from "node:crypto"
import { setTimeout as pause } from "node:timers/promises"

import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { emailTokens, passwordTokens, readers, sessions } from "./db/schema"
import { addReader, resetDb, testDb } from "./db/testing"
import { createEmailToken, findEmailToken } from "./email-tokens"
import {
  createPasswordToken,
  deletePasswordToken,
  findPasswordToken,
  PASSWORD_LINK_MINUTES,
  resetPassword,
} from "./password-tokens"
import { deleteReader, findReaderByName } from "./readers"
import { createSession, readerForToken } from "./sessions"

const db = testDb()
const now = new Date("2026-12-26T12:00:00Z")
const later = new Date(now.getTime() + 60 * 60_000)

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

function links(readerId: number) {
  return db
    .select()
    .from(passwordTokens)
    .where(eq(passwordTokens.readerId, readerId))
}

async function hashOf(name: string) {
  return (await findReaderByName(db, name))?.passwordHash
}

describe("a reset link", () => {
  it("lasts an hour", () => {
    expect(PASSWORD_LINK_MINUTES).toBe(60)
  })

  it("is 43 characters and only its hash is stored", async () => {
    const ada = await addReader(db, "Ada")
    const token = await createPasswordToken(db, ada.id, now)
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const [row] = await links(ada.id)
    expect(row.tokenHash).toBe(createHash("sha256").update(token).digest("hex"))
    expect(row.expiresAt).toEqual(later)
    expect(JSON.stringify(row)).not.toContain(token)
  })

  it("replaces the reader's earlier one", async () => {
    const ada = await addReader(db, "Ada")
    const first = await createPasswordToken(db, ada.id, now)
    const second = await createPasswordToken(db, ada.id, now)
    expect(await findPasswordToken(db, first, now)).toBeNull()
    expect(await findPasswordToken(db, second, now)).not.toBeNull()
    expect(await db.select().from(passwordTokens)).toHaveLength(1)
  })

  it("is one per reader even when two are made at once", async () => {
    const ada = await addReader(db, "Ada")
    const made = await Promise.all([
      createPasswordToken(db, ada.id, now),
      createPasswordToken(db, ada.id, now),
    ])
    expect(await db.select().from(passwordTokens)).toHaveLength(1)
    const found = await Promise.all(
      made.map((token) => findPasswordToken(db, token, now))
    )
    expect(found.filter(Boolean)).toHaveLength(1)
  })

  it("leaves another reader's link alone", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    const graces = await createPasswordToken(db, grace.id, now)
    await createPasswordToken(db, ada.id, now)
    await createPasswordToken(db, ada.id, now)
    expect(await findPasswordToken(db, graces, now)).toEqual({
      id: grace.id,
      name: "Grace",
    })
  })

  it("is found with its reader, and not when unknown, empty, too long or an hour old", async () => {
    const ada = await addReader(db, "Ada")
    const token = await createPasswordToken(db, ada.id, now)
    expect(await findPasswordToken(db, token, now)).toEqual({
      id: ada.id,
      name: "Ada",
    })
    const almost = new Date(later.getTime() - 1)
    expect(await findPasswordToken(db, token, almost)).not.toBeNull()
    expect(await findPasswordToken(db, token, later)).toBeNull()
    for (const other of ["", "nope", "a".repeat(129), `${token}\u0000`]) {
      expect(await findPasswordToken(db, other, now)).toBeNull()
    }
  })

  it("is withdrawn, and another reader's stays", async () => {
    const ada = await addReader(db, "Ada")
    const grace = await addReader(db, "Grace")
    const adas = await createPasswordToken(db, ada.id, now)
    const graces = await createPasswordToken(db, grace.id, now)
    await deletePasswordToken(db, adas)
    await deletePasswordToken(db, "")
    await deletePasswordToken(db, "no such link")
    expect(await findPasswordToken(db, adas, now)).toBeNull()
    expect(await findPasswordToken(db, graces, now)).not.toBeNull()
  })

  it("goes with the reader", async () => {
    const ada = await addReader(db, "Ada")
    await createPasswordToken(db, ada.id, now)
    await deleteReader(db, ada.id)
    expect(await db.select().from(passwordTokens)).toEqual([])
  })
})

describe("resetting a password", () => {
  it("sets it, and ends the link, the sessions and a pending address link", async () => {
    const ada = await addReader(db, "Ada", "old")
    const grace = await addReader(db, "Grace", "hers")
    const adasSession = await createSession(db, ada.id, now)
    await createSession(db, ada.id, now)
    const gracesSession = await createSession(db, grace.id, now)
    await createEmailToken(db, ada.id, "ada@example.org", now)
    const gracesAddress = await createEmailToken(
      db,
      grace.id,
      "grace@example.org",
      now
    )
    const gracesLink = await createPasswordToken(db, grace.id, now)
    const token = await createPasswordToken(db, ada.id, now)

    expect(await resetPassword(db, token, "new", now)).toEqual({
      id: ada.id,
      name: "Ada",
    })
    expect(await hashOf("Ada")).toBe("new")
    expect(await links(ada.id)).toEqual([])
    expect(
      await db.select().from(sessions).where(eq(sessions.readerId, ada.id))
    ).toEqual([])
    expect(
      await db
        .select()
        .from(emailTokens)
        .where(eq(emailTokens.readerId, ada.id))
    ).toEqual([])
    expect(await readerForToken(db, adasSession.token, now)).toBeNull()

    expect(await hashOf("Grace")).toBe("hers")
    expect(await readerForToken(db, gracesSession.token, now)).toEqual({
      id: grace.id,
      name: "Grace",
    })
    expect(await findEmailToken(db, gracesAddress, now)).not.toBeNull()
    expect(await findPasswordToken(db, gracesLink, now)).not.toBeNull()
  })

  it("keeps the reader's address and their log's visibility", async () => {
    const ada = await addReader(db, "Ada", "old")
    const token = await createPasswordToken(db, ada.id, now)
    await resetPassword(db, token, "new", now)
    const [row] = await db.select().from(readers)
    expect(row.email).toBe("ada@example.com")
    expect(row.isPublic).toBe(false)
  })

  it("works once", async () => {
    const ada = await addReader(db, "Ada", "old")
    const token = await createPasswordToken(db, ada.id, now)
    await resetPassword(db, token, "new", now)
    expect(await resetPassword(db, token, "again", now)).toBeNull()
    expect(await hashOf("Ada")).toBe("new")
  })

  it("lets one of two presses win", async () => {
    const ada = await addReader(db, "Ada", "old")
    const token = await createPasswordToken(db, ada.id, now)
    const pressed = await Promise.all([
      resetPassword(db, token, "a", now),
      resetPassword(db, token, "b", now),
    ])
    expect(pressed.filter(Boolean)).toEqual([{ id: ada.id, name: "Ada" }])
    const winner = pressed[0] ? "a" : "b"
    expect(await hashOf("Ada")).toBe(winner)
  })

  // The two tests below hold another change to the reader open between its
  // steps. A reset that took its locks in another order would wait for it
  // while it waits for the reset, and the database would stop one of them.
  function settled(reset: Promise<unknown>) {
    return reset.then(
      (value) => ({ value }),
      (error: unknown) => ({ error })
    )
  }

  it("waits for an address being confirmed, which ends the link", async () => {
    const ada = await addReader(db, "Ada", "old")
    await createEmailToken(db, ada.id, "ada@example.org", now)
    const token = await createPasswordToken(db, ada.id, now)
    let reset: ReturnType<typeof settled> | undefined
    // The steps of confirmEmail, in its order.
    await db.transaction(async (tx) => {
      await tx
        .select()
        .from(emailTokens)
        .where(eq(emailTokens.readerId, ada.id))
        .for("update")
      reset = settled(resetPassword(db, token, "new", now))
      await pause(300)
      await tx
        .update(readers)
        .set({ email: "ada@example.org" })
        .where(eq(readers.id, ada.id))
      await tx.delete(emailTokens).where(eq(emailTokens.readerId, ada.id))
      await tx.delete(passwordTokens).where(eq(passwordTokens.readerId, ada.id))
    })
    expect(await reset).toEqual({ value: null })
    expect(await hashOf("Ada")).toBe("old")
  })

  it("waits for a password being changed, which ends the link", async () => {
    const ada = await addReader(db, "Ada", "old")
    await createEmailToken(db, ada.id, "ada@example.org", now)
    const token = await createPasswordToken(db, ada.id, now)
    let reset: ReturnType<typeof settled> | undefined
    // The steps of updatePassword, in its order.
    await db.transaction(async (tx) => {
      await tx.delete(emailTokens).where(eq(emailTokens.readerId, ada.id))
      reset = settled(resetPassword(db, token, "new", now))
      await pause(300)
      await tx.delete(passwordTokens).where(eq(passwordTokens.readerId, ada.id))
      await tx
        .update(readers)
        .set({ passwordHash: "changed" })
        .where(eq(readers.id, ada.id))
    })
    expect(await reset).toEqual({ value: null })
    expect(await hashOf("Ada")).toBe("changed")
  })

  it("does nothing an hour later, or for an unknown, empty or too long token", async () => {
    const ada = await addReader(db, "Ada", "old")
    const token = await createPasswordToken(db, ada.id, now)
    expect(await resetPassword(db, token, "new", later)).toBeNull()
    for (const other of ["", "nope", "a".repeat(129), `${token}\u0000`]) {
      expect(await resetPassword(db, other, "new", now)).toBeNull()
    }
    expect(await hashOf("Ada")).toBe("old")
    expect(await links(ada.id)).toHaveLength(1)
  })
})
