import { spawn } from "node:child_process"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { readers, sessions } from "../src/lib/db/schema"
import { addReader, makePublic, resetDb, testDb } from "../src/lib/db/testing"
import { NAME_RULE } from "../src/lib/names"
import { verifyPassword } from "../src/lib/password"

const db = testDb()
const script = "scripts/set-password.ts"
const first = "correct horse battery"
const second = "staple staple staple"

beforeEach(() => resetDb(db))
afterAll(() => db.$client.end())

interface Result {
  code: number | null
  stdout: string
  stderr: string
}

function run(
  command: string,
  args: string[],
  input: (write: (text: string) => void, output: () => string) => void,
  env: NodeJS.ProcessEnv = process.env
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (chunk) => (stdout += chunk))
    child.stderr.on("data", (chunk) => (stderr += chunk))
    child.on("error", reject)
    child.on("close", (code) => resolve({ code, stdout, stderr }))
    input(
      (text) => child.stdin.write(text),
      () => stdout + stderr
    )
    if (!child.stdin.writableEnded && command === process.execPath)
      child.stdin.end()
  })
}

function setPassword(
  args: string[],
  password: string,
  env?: NodeJS.ProcessEnv
) {
  return run(
    process.execPath,
    [script, ...args],
    (write) => write(`${password}\n`),
    env
  )
}

describe("set-password", () => {
  it("creates a reader whose password verifies", async () => {
    const result = await setPassword(["Ada"], first)
    expect(result).toEqual({ code: 0, stdout: "Created Ada\n", stderr: "" })
    const [ada] = await db.select().from(readers)
    expect(ada.name).toBe("Ada")
    expect(ada.isPublic).toBe(false)
    expect(await verifyPassword(first, ada.passwordHash)).toBe(true)
  })

  it.each(["Ada Lovelace", "a", "A".repeat(31), "ada.l", "ada/l"])(
    "refuses to create a reader named %j",
    async (name) => {
      const result = await setPassword([name], first)
      expect(result).toEqual({ code: 1, stdout: "", stderr: `${NAME_RULE}\n` })
      expect(await db.select().from(readers)).toEqual([])
    }
  )

  it("still replaces the password of a name from before the rule", async () => {
    const old = await addReader(db, "Ada Lovelace", "unset")
    await makePublic(db, old.id)
    const result = await setPassword(["ada lovelace"], second)
    expect(result).toEqual({
      code: 0,
      stdout: "Updated Ada Lovelace\n",
      stderr: "",
    })
    const [reader] = await db.select().from(readers)
    expect(await verifyPassword(second, reader.passwordHash)).toBe(true)
    expect(reader.isPublic).toBe(true)
  })

  it("replaces the password and ends the reader's sessions", async () => {
    await setPassword(["Ada"], first)
    const [ada] = await db.select().from(readers)
    await db.insert(sessions).values({
      tokenHash: "abc",
      readerId: ada.id,
      expiresAt: new Date(Date.now() + 60_000),
    })
    const result = await setPassword(["Ada"], second)
    expect(result).toEqual({ code: 0, stdout: "Updated Ada\n", stderr: "" })
    const [updated] = await db.select().from(readers)
    expect(await verifyPassword(second, updated.passwordHash)).toBe(true)
    expect(await verifyPassword(first, updated.passwordHash)).toBe(false)
    expect(await db.select().from(sessions)).toEqual([])
  })

  it("finds a reader whatever the case of the name", async () => {
    await setPassword(["Ada"], first)
    const result = await setPassword(["  ADA "], second)
    expect(result.stdout).toBe("Updated Ada\n")
    expect(await db.select().from(readers)).toHaveLength(1)
  })

  it("refuses a password of eleven characters", async () => {
    await setPassword(["Ada"], first)
    const result = await setPassword(["Ada"], "elevenchars")
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("at least 12 characters")
    const [ada] = await db.select().from(readers)
    expect(await verifyPassword(first, ada.passwordHash)).toBe(true)
  })

  it("refuses a password longer than the site accepts", async () => {
    const result = await setPassword(["Ada"], "a".repeat(1001))
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("at most 1000 characters")
    expect(await db.select().from(readers)).toEqual([])
  })

  it("takes a password of exactly the longest length", async () => {
    const longest = "a".repeat(1000)
    const result = await setPassword(["Ada"], longest)
    expect(result.code).toBe(0)
    const [ada] = await db.select().from(readers)
    expect(await verifyPassword(longest, ada.passwordHash)).toBe(true)
  })

  it("refuses to run without a name", async () => {
    const result = await setPassword([], first)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("Usage: set-password <name>")
    expect(await db.select().from(readers)).toEqual([])
  })

  it("says so when the database is not configured", async () => {
    const result = await setPassword(["Ada"], first, {
      ...process.env,
      DATABASE_URL: "",
    })
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("DATABASE_URL is not set")
  })

  // util-linux script(1) gives the command a terminal; the BSD one has no -c.
  it.skipIf(process.platform !== "linux")(
    "does not echo a password typed at a terminal",
    async () => {
      let timer: NodeJS.Timeout | undefined
      const result = await run(
        "script",
        ["-qec", `${process.execPath} ${script} Ada`, "/dev/null"],
        (write, output) => {
          timer = setInterval(() => {
            if (!output().includes("Password for Ada:")) return
            clearInterval(timer)
            write(`${first}\r`)
          }, 20)
        }
      ).finally(() => clearInterval(timer))
      expect(result.stdout).toContain("Password for Ada:")
      expect(result.stdout).toContain("Created Ada")
      expect(result.stdout).not.toContain(first)
      const [ada] = await db.select().from(readers)
      expect(await verifyPassword(first, ada.passwordHash)).toBe(true)
    }
  )
})
