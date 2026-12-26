import { spawn } from "node:child_process"

import { eq, sql } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { emailTokens, readers, sessions } from "../src/lib/db/schema"
import {
  addReader,
  addUnconfirmedReader,
  makePublic,
  resetDb,
  testDb,
} from "../src/lib/db/testing"
import { EMAIL_RULE } from "../src/lib/email-address"
import { createEmailToken } from "../src/lib/email-tokens"
import { NAME_RULE } from "../src/lib/names"
import { verifyPassword } from "../src/lib/password"

const db = testDb()
const script = "scripts/set-password.ts"
const first = "correct horse battery"
const second = "staple staple staple"
const address = "ada@example.com"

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
  input: (
    write: (text: string) => void,
    output: () => string
  ) => void | Promise<void>,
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
    Promise.resolve(
      input(
        (text) => child.stdin.write(text),
        () => stdout + stderr
      )
    ).then(() => {
      if (!child.stdin.writableEnded && command === process.execPath)
        child.stdin.end()
    }, reject)
  })
}

// Resolves once the command has looked the name up and waits for the password.
async function lookedUp() {
  const lookup = "%SELECT id FROM readers WHERE lower(name)%"
  for (let attempt = 0; attempt < 400; attempt++) {
    const waiting = await db.execute(sql`
      SELECT 1 FROM pg_stat_activity
      WHERE pid <> pg_backend_pid() AND state = 'idle' AND query LIKE ${lookup}
    `)
    if (waiting.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error("set-password never looked the name up")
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
  it("creates a reader whose password verifies, with a confirmed address", async () => {
    const result = await setPassword(["Ada", " Ada@Example.com "], first)
    expect(result).toEqual({ code: 0, stdout: "Created Ada\n", stderr: "" })
    const [ada] = await db.select().from(readers)
    expect(ada.name).toBe("Ada")
    expect(ada.email).toBe("Ada@Example.com")
    expect(ada.isPublic).toBe(false)
    expect(await verifyPassword(first, ada.passwordHash)).toBe(true)
  })

  it.each(["Ada Lovelace", "a", "A".repeat(31), "ada.l", "ada/l"])(
    "refuses to create a reader named %j",
    async (name) => {
      const result = await setPassword([name, address], first)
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

  it("says so when the reader it updated still has no address", async () => {
    await addUnconfirmedReader(db, "Mary")
    const result = await setPassword(["mary"], second)
    expect(result).toEqual({
      code: 0,
      stdout: "Updated Mary\n",
      stderr:
        "Mary has no confirmed email address, so the site will ask for one at sign-in. To set it here: set-password Mary <email>\n",
    })
    const [reader] = await db.select().from(readers)
    expect(await verifyPassword(second, reader.passwordHash)).toBe(true)
    expect(reader.email).toBeNull()
  })

  it("needs an address to create a reader", async () => {
    const result = await setPassword(["Mary"], first)
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr:
        "Give an address to create a reader: set-password <name> <email>\n",
    })
    expect(await db.select().from(readers)).toEqual([])
  })

  it.each(["ada", "ada@example", "ada@example.com,eve@example.com"])(
    "refuses the address %j",
    async (email) => {
      const result = await setPassword(["Ada", email], first)
      expect(result).toEqual({ code: 1, stdout: "", stderr: `${EMAIL_RULE}\n` })
      expect(await db.select().from(readers)).toEqual([])
    }
  )

  it("replaces an address and removes the reader's links", async () => {
    const ada = await addReader(db, "Ada")
    await createEmailToken(db, ada.id, "ada@example.net")
    const result = await setPassword(["Ada", "ada@example.org"], second)
    expect(result).toEqual({ code: 0, stdout: "Updated Ada\n", stderr: "" })
    const [updated] = await db.select().from(readers)
    expect(updated.email).toBe("ada@example.org")
    expect(await verifyPassword(second, updated.passwordHash)).toBe(true)
    expect(await db.select().from(emailTokens)).toEqual([])
  })

  it("removes a pending link when no address is given, and keeps the address", async () => {
    const ada = await addReader(db, "Ada")
    await createEmailToken(db, ada.id, "ada@example.net")
    await setPassword(["Ada"], second)
    const [updated] = await db.select().from(readers)
    expect(updated.email).toBe(address)
    expect(await db.select().from(emailTokens)).toEqual([])
  })

  it("refuses an address another reader has, for a reader who exists", async () => {
    await addReader(db, "Ada")
    await addReader(db, "Grace")
    const result = await setPassword(["Grace", "ADA@example.com"], second)
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "That address belongs to another reader. Nothing was changed.\n",
    })
    const rows = await db.select().from(readers).orderBy(readers.name)
    expect(rows.map((row) => [row.name, row.passwordHash, row.email])).toEqual([
      ["Ada", "unset", address],
      ["Grace", "unset", "grace@example.com"],
    ])
  })

  it("refuses an address another reader has, for a new reader", async () => {
    await addReader(db, "Ada")
    const result = await setPassword(["Mary", address], second)
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "That address belongs to another reader. Nothing was changed.\n",
    })
    expect(await db.select().from(readers)).toHaveLength(1)
  })

  it("replaces the password and ends the reader's sessions", async () => {
    await setPassword(["Ada", address], first)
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
    expect(updated.email).toBe(address)
    expect(await db.select().from(sessions)).toEqual([])
  })

  it("leaves alone a reader who took the name while the password was typed", async () => {
    const result = await run(
      process.execPath,
      [script, "Ada", "ada@example.org"],
      async (write) => {
        await lookedUp()
        const theirs = await addReader(db, "ada", "theirs")
        await db.insert(sessions).values({
          tokenHash: "abc",
          readerId: theirs.id,
          expiresAt: new Date(Date.now() + 60_000),
        })
        write(`${first}\n`)
      }
    )
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr:
        "Someone took the name Ada while you were typing. Nothing was changed.\n",
    })
    const rows = await db.select().from(readers)
    expect(rows.map((row) => [row.name, row.passwordHash])).toEqual([
      ["ada", "theirs"],
    ])
    expect(await db.select().from(sessions)).toHaveLength(1)
  })

  it("leaves alone a reader who replaced the one it looked up", async () => {
    const old = await addReader(db, "Ada", "old")
    const result = await run(
      process.execPath,
      [script, "Ada"],
      async (write) => {
        await lookedUp()
        await db.delete(readers).where(eq(readers.id, old.id))
        await addReader(db, "Ada", "theirs")
        write(`${second}\n`)
      }
    )
    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "Ada was deleted while you were typing. Nothing was changed.\n",
    })
    const rows = await db.select().from(readers)
    expect(rows.map((row) => [row.name, row.passwordHash])).toEqual([
      ["Ada", "theirs"],
    ])
  })

  it("finds a reader whatever the case of the name", async () => {
    await setPassword(["Ada", address], first)
    const result = await setPassword(["  ADA "], second)
    expect(result.stdout).toBe("Updated Ada\n")
    expect(await db.select().from(readers)).toHaveLength(1)
  })

  it("refuses a password of eleven characters", async () => {
    await setPassword(["Ada", address], first)
    const result = await setPassword(["Ada"], "elevenchars")
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("at least 12 characters")
    const [ada] = await db.select().from(readers)
    expect(await verifyPassword(first, ada.passwordHash)).toBe(true)
  })

  it("refuses a password longer than the site accepts", async () => {
    const result = await setPassword(["Ada", address], "a".repeat(1001))
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("at most 1000 characters")
    expect(await db.select().from(readers)).toEqual([])
  })

  it("takes a password of exactly the longest length", async () => {
    const longest = "a".repeat(1000)
    const result = await setPassword(["Ada", address], longest)
    expect(result.code).toBe(0)
    const [ada] = await db.select().from(readers)
    expect(await verifyPassword(longest, ada.passwordHash)).toBe(true)
  })

  it("refuses to run without a name", async () => {
    const result = await setPassword([], first)
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("Usage: set-password <name> [email]")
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
        ["-qec", `${process.execPath} ${script} Ada ${address}`, "/dev/null"],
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
