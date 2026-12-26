import { spawn } from "node:child_process"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { notes, readers, readings, sessions, works } from "../src/lib/db/schema"
import { addReader, resetDb, testDb } from "../src/lib/db/testing"
import { addNote } from "../src/lib/notes"
import { createSession } from "../src/lib/sessions"
import { addReading, addWorkWithReading, getWork } from "../src/lib/works"

const db = testDb()
const none = { startedOn: null, finishedOn: null }
const book = {
  kind: "book" as const,
  title: "The Dispossessed",
  creators: "Ursula K. Le Guin",
  url: null,
  isbn: null,
  venue: null,
  doi: null,
  fandom: null,
  wordCount: null,
}

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

interface Result {
  code: number | null
  stdout: string
  stderr: string
}

function deleteReader(
  args: string[],
  env: NodeJS.ProcessEnv = process.env
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["scripts/delete-reader.ts", ...args],
      { env, stdio: ["ignore", "pipe", "pipe"] }
    )
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk) => (stdout += chunk))
    child.stderr.on("data", (chunk) => (stderr += chunk))
    child.on("error", reject)
    child.on("close", (code) => resolve({ code, stdout, stderr }))
  })
}

// A reader with one work, the given number of readings of it, a note and a session.
async function withLog(name: string, readingCount: number) {
  const reader = await addReader(db, name)
  const { workId } = await addWorkWithReading(db, reader.id, book, none)
  for (let i = 1; i < readingCount; i++) {
    await addReading(db, reader.id, workId, none)
  }
  const [reading] = (await getWork(db, workId))!.readings
  await addNote(db, reader.id, reading.id, `a note by ${name}`)
  await createSession(db, reader.id)
  return reader
}

async function left() {
  return {
    readers: (await db.select().from(readers)).map((row) => row.name),
    works: (await db.select().from(works)).length,
    readings: (await db.select().from(readings)).length,
    notes: (await db.select().from(notes)).map((row) => row.body),
    sessions: (await db.select().from(sessions)).length,
  }
}

describe("delete-reader", () => {
  it("removes the reader with everything they own and says what went", async () => {
    await withLog("Ada", 2)
    await withLog("Grace", 1)
    const result = await deleteReader(["ada"])
    expect(result).toEqual({
      code: 0,
      stdout: "Deleted Ada: 1 work, 2 readings, 1 note\n",
      stderr: "",
    })
    expect(await left()).toEqual({
      readers: ["Grace"],
      works: 1,
      readings: 1,
      notes: ["a note by Grace"],
      sessions: 1,
    })
  })

  it("removes a reader who has nothing", async () => {
    await addReader(db, "Ada")
    const result = await deleteReader(["Ada"])
    expect(result.stdout).toBe("Deleted Ada: 0 works, 0 readings, 0 notes\n")
    expect(await db.select().from(readers)).toEqual([])
  })

  it("removes a reader whose name is from before the name rule", async () => {
    await addReader(db, "Ada Lovelace")
    await addReader(db, "Ada")
    const result = await deleteReader(["ada lovelace"])
    expect(result.stdout).toBe(
      "Deleted Ada Lovelace: 0 works, 0 readings, 0 notes\n"
    )
    expect((await left()).readers).toEqual(["Ada"])
  })

  it("says so when nobody has the name, and removes nothing", async () => {
    await withLog("Ada", 1)
    const result = await deleteReader(["Mallory"])
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "No reader named Mallory.\n",
    })
    expect((await left()).readers).toEqual(["Ada"])
    expect((await deleteReader(["%"])).code).toBe(1)
    expect((await deleteReader(["a%"])).code).toBe(1)
    expect((await left()).works).toBe(1)
  })

  it("refuses to run without a name", async () => {
    await withLog("Ada", 1)
    const result = await deleteReader([])
    expect(result.code).toBe(1)
    expect(result.stderr).toMatch(/^Usage: delete-reader <name>/)
    expect((await deleteReader(["  "])).code).toBe(1)
    expect((await left()).readers).toEqual(["Ada"])
  })

  it("says so when the database is not configured", async () => {
    const result = await deleteReader(["Ada"], {
      ...process.env,
      DATABASE_URL: "",
    })
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("DATABASE_URL is not set")
  })
})
