import { spawn } from "node:child_process"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { entries, readers, sessions } from "../src/lib/db/schema"
import { addReader, entryInput, resetDb, testDb } from "../src/lib/db/testing"
import { addEntry } from "../src/lib/entries"
import { createSession } from "../src/lib/sessions"

const db = testDb()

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

// A reader with the given number of entries, notes on the first and a session.
async function withLog(name: string, entryCount: number) {
  const reader = await addReader(db, name)
  await addEntry(db, reader.id, entryInput({ notes: `a note by ${name}` }))
  for (let i = 1; i < entryCount; i++) {
    await addEntry(db, reader.id, entryInput())
  }
  await createSession(db, reader.id)
  return reader
}

async function left() {
  return {
    readers: (await db.select().from(readers)).map((row) => row.name),
    entries: (await db.select().from(entries)).map((row) => row.notes),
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
      stdout: "Deleted Ada: 2 entries\n",
      stderr: "",
    })
    expect(await left()).toEqual({
      readers: ["Grace"],
      entries: ["a note by Grace"],
      sessions: 1,
    })
  })

  it("removes a reader who has nothing", async () => {
    await addReader(db, "Ada")
    const result = await deleteReader(["Ada"])
    expect(result.stdout).toBe("Deleted Ada: 0 entries\n")
    expect(await db.select().from(readers)).toEqual([])
  })

  it("removes a reader whose name is from before the name rule", async () => {
    await addReader(db, "Ada Lovelace")
    await addReader(db, "Ada")
    const result = await deleteReader(["ada lovelace"])
    expect(result.stdout).toBe("Deleted Ada Lovelace: 0 entries\n")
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
    expect((await left()).entries).toHaveLength(1)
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
