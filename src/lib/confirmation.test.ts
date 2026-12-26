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

import { sendConfirmation } from "./confirmation"
import { emailTokens } from "./db/schema"
import { addUnconfirmedReader, resetDb, testDb } from "./db/testing"
import { findEmailToken } from "./email-tokens"
import type { MailSettings } from "./mail"
import { type Sink, startSink } from "./testing/smtp-sink"

const db = testDb()
const HOUR = 3_600_000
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
  const token = /\/confirm\?token=([A-Za-z0-9_-]+)/.exec(text)?.[1]
  if (!token) throw new Error(`No link in: ${text}`)
  return token
}

describe("sending a confirmation", () => {
  it("sends a link that confirms the address it was sent to", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    expect(
      await sendConfirmation(db, mary, "mary@example.com", settings, now)
    ).toBe("sent")
    const message = await sink.next("mary@example.com")
    expect(message.subject).toBe("Confirm your email for Reading Log")
    expect(message.text).toContain("Hello Mary,")
    expect(await findEmailToken(db, tokenIn(message.text), now)).toEqual({
      readerId: mary.id,
      name: "Mary",
      email: "mary@example.com",
    })
  })

  it("does nothing when mail is off", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    expect(
      await sendConfirmation(db, mary, "mary@example.com", null, now)
    ).toBe("off")
    expect(await db.select().from(emailTokens)).toEqual([])
    expect(sink.count()).toBe(0)
  })

  it("does nothing past a limit, and leaves the last link working", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    const later = (minutes: number) =>
      new Date(now.getTime() + minutes * 60_000)
    for (const minutes of [0, 1, 2]) {
      expect(
        await sendConfirmation(
          db,
          mary,
          "mary@example.com",
          settings,
          later(minutes)
        )
      ).toBe("sent")
    }
    expect(
      await sendConfirmation(db, mary, "mary@example.com", settings, later(3))
    ).toBe("limited")
    expect(sink.count()).toBe(3)
    await sink.next("mary@example.com")
    await sink.next("mary@example.com")
    const third = await sink.next("mary@example.com")
    expect(
      await findEmailToken(db, tokenIn(third.text), later(3))
    ).not.toBeNull()
    expect(
      await sendConfirmation(
        db,
        mary,
        "mary@example.com",
        settings,
        new Date(now.getTime() + HOUR)
      )
    ).toBe("sent")
  })

  it("reports a message that could not be sent, without the address", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    await sink.stop()
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(
      await sendConfirmation(db, mary, "mary@example.com", settings, now)
    ).toBe("failed")
    expect(logged).toHaveBeenCalledTimes(1)
    const said = printed(logged.mock.calls)
    expect(said).toContain(`reader ${mary.id}`)
    expect(said).toContain("ECONNREFUSED")
    expect(said).not.toContain("mary@example.com")
  })

  it("keeps the address out of the log when the server names it in a refusal", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    sink.refuse("mary@example.com")
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(
      await sendConfirmation(db, mary, "mary@example.com", settings, now)
    ).toBe("failed")
    expect(logged).toHaveBeenCalledTimes(1)
    const said = printed(logged.mock.calls)
    expect(said).toContain(`reader ${mary.id}`)
    expect(said).toContain("550")
    expect(said).toContain("RCPT TO")
    expect(said).not.toMatch(/mary@example\.com/i)
    expect(sink.count()).toBe(0)
  })

  it("leaves no link behind for a message that could not be sent", async () => {
    const mary = await addUnconfirmedReader(db, "Mary")
    vi.spyOn(console, "error").mockImplementation(() => {})
    sink.refuse("mary@example.org")
    expect(
      await sendConfirmation(db, mary, "mary@example.org", settings, now)
    ).toBe("failed")
    expect(await db.select().from(emailTokens)).toEqual([])
  })
})
