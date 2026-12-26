import { inspect } from "node:util"

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { passwordTokens } from "./db/schema"
import { addReader, addUnconfirmedReader, resetDb, testDb } from "./db/testing"
import { createEmailToken } from "./email-tokens"
import type { MailSettings } from "./mail"
import { sendPasswordReset } from "./password-reset"
import { findPasswordToken } from "./password-tokens"
import { allowMail } from "./rate-limit"
import { type Sink, startSink } from "./testing/smtp-sink"

const db = testDb()
// The limits are shared by the whole module, so each test has a day of its own.
let day = 0
let now = new Date(0)
let sink: Sink
let settings: MailSettings

beforeEach(async () => {
  await resetDb(db)
  day += 1
  now = new Date(Date.UTC(2026, 11, day, 12))
  sink = await startSink()
  settings = {
    host: "127.0.0.1",
    port: sink.port,
    from: "Reading Log <reading@example.com>",
    requireTls: false,
  }
})
afterEach(async () => {
  vi.restoreAllMocks()
  await sink.stop()
})
afterAll(() => db.$client.end())

// What console.error prints, with everything an error object carries.
function printed(calls: unknown[][]): string {
  return calls
    .flat()
    .map((part) =>
      typeof part === "string"
        ? part
        : inspect(part, { depth: 8, showHidden: true })
    )
    .join(" ")
}

function tokenIn(text: string): string {
  const token = /\/reset\?token=([A-Za-z0-9_-]+)/.exec(text)?.[1]
  if (!token) throw new Error(`No link in: ${text}`)
  return token
}

describe("asking for a password reset", () => {
  it("sends a link to the stored address, whatever case was typed", async () => {
    const ada = await addReader(db, "Ada")
    expect(
      await sendPasswordReset(db, " ADA@Example.com ", settings, now)
    ).toBe("sent")
    const message = await sink.next("ada@example.com")
    expect(message.to).toBe("ada@example.com")
    expect(message.subject).toBe("Reset your password for Reading Log")
    expect(message.text).toContain("Hello Ada,")
    expect(await findPasswordToken(db, tokenIn(message.text), now)).toEqual({
      id: ada.id,
      name: "Ada",
    })
    expect(sink.count()).toBe(1)
  })

  it("sends nothing for an address without an account, or one only waiting to be confirmed", async () => {
    await addReader(db, "Ada")
    const mary = await addUnconfirmedReader(db, "Mary")
    await createEmailToken(db, mary.id, "mary@example.com", now)
    for (const typed of ["nobody@example.com", "mary@example.com"]) {
      expect(await sendPasswordReset(db, typed, settings, now)).toBe("none")
    }
    expect(await db.select().from(passwordTokens)).toEqual([])
    expect(sink.count()).toBe(0)
  })

  it("does nothing when mail is off", async () => {
    await addReader(db, "Ada")
    expect(await sendPasswordReset(db, "ada@example.com", null, now)).toBe(
      "off"
    )
    expect(await db.select().from(passwordTokens)).toEqual([])
    expect(sink.count()).toBe(0)
  })

  it("counts a request against the address when it has no account", async () => {
    for (let i = 0; i < 3; i++) {
      expect(
        await sendPasswordReset(db, "Nobody@example.com", settings, now)
      ).toBe("none")
    }
    // A sign-up with that address now meets the limit, as it would for one
    // that has an account.
    expect(allowMail("nobody@example.com", 99, now.getTime())).toBe(false)
    expect(
      await sendPasswordReset(db, "nobody@example.com", settings, now)
    ).toBe("limited")
  })

  it("counts a request against the address when it has an account, and keeps the last link working", async () => {
    await addReader(db, "Ada")
    const later = (minutes: number) =>
      new Date(now.getTime() + minutes * 60_000)
    for (const minutes of [0, 1, 2]) {
      expect(
        await sendPasswordReset(db, "ada@example.com", settings, later(minutes))
      ).toBe("sent")
    }
    expect(
      await sendPasswordReset(db, "ada@example.com", settings, later(3))
    ).toBe("limited")
    expect(allowMail("ada@example.com", 99, later(3).getTime())).toBe(false)
    expect(sink.count()).toBe(3)
    await sink.next("ada@example.com")
    await sink.next("ada@example.com")
    const third = await sink.next("ada@example.com")
    expect(
      await findPasswordToken(db, tokenIn(third.text), later(3))
    ).not.toBeNull()
  })

  it("stops at the limit for one reader, with nothing sent", async () => {
    const ada = await addReader(db, "Ada")
    // Three messages for Ada went to other addresses, as changes of address do.
    for (const other of ["one", "two", "three"]) {
      expect(allowMail(`${other}@example.org`, ada.id, now.getTime())).toBe(
        true
      )
    }
    expect(await sendPasswordReset(db, "ada@example.com", settings, now)).toBe(
      "limited"
    )
    expect(await db.select().from(passwordTokens)).toEqual([])
    expect(sink.count()).toBe(0)
  })

  it("reports a message that could not be sent, withdraws its link, and logs no address", async () => {
    const ada = await addReader(db, "Ada")
    sink.refuse("ada@example.com")
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await sendPasswordReset(db, "ada@example.com", settings, now)).toBe(
      "failed"
    )
    expect(await db.select().from(passwordTokens)).toEqual([])
    expect(logged).toHaveBeenCalledTimes(1)
    const said = printed(logged.mock.calls)
    expect(said).toContain(`reader ${ada.id}`)
    expect(said).toContain("550")
    expect(said).not.toMatch(/ada@example\.com/i)
    expect(sink.count()).toBe(0)
  })

  it("fails the same way when the mail server is down", async () => {
    await addReader(db, "Ada")
    await sink.stop()
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await sendPasswordReset(db, "ada@example.com", settings, now)).toBe(
      "failed"
    )
    expect(await db.select().from(passwordTokens)).toEqual([])
    expect(printed(logged.mock.calls)).toContain("ECONNREFUSED")
  })
})
