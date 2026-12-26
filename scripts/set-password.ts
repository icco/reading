import { createInterface } from "node:readline"

import postgres from "postgres"

import { isValidName, NAME_RULE } from "../src/lib/names.ts"
import {
  hashPassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "../src/lib/password.ts"

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

async function readLine(): Promise<string> {
  for await (const line of createInterface({ input: process.stdin })) {
    return line
  }
  return ""
}

function readHidden(prompt: string): Promise<string> {
  const { stdin, stdout } = process
  return new Promise((resolve, reject) => {
    let typed = ""
    const finish = (settle: () => void) => {
      stdin.off("data", onData)
      stdin.setRawMode(false)
      stdin.pause()
      stdout.write("\n")
      settle()
    }
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          return finish(() => resolve(typed))
        }
        if (char === "\u0003") {
          return finish(() => reject(new Error("Cancelled.")))
        }
        typed =
          char === "\u007f" || char === "\b" ? typed.slice(0, -1) : typed + char
      }
    }
    stdout.write(prompt)
    stdin.setRawMode(true)
    stdin.setEncoding("utf8")
    stdin.on("data", onData)
    stdin.resume()
  })
}

const name = (process.argv[2] ?? "").trim()
if (!name) {
  fail(
    "Usage: set-password <name>\nCreates the reader or replaces their password, read from standard input."
  )
}
const url = process.env.DATABASE_URL
if (!url) fail("DATABASE_URL is not set.")

const sql = postgres(url, { max: 1, onnotice: () => {} })
try {
  // The name rule is for new readers. A name from before it keeps working.
  const [existing] = await sql<{ id: number }[]>`
    SELECT id FROM readers WHERE lower(name) = lower(${name})
  `
  if (!existing && !isValidName(name)) throw new Error(NAME_RULE)
  const password = process.stdin.isTTY
    ? await readHidden(`Password for ${name}: `)
    : await readLine()
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Use at most ${MAX_PASSWORD_LENGTH} characters.`)
  }
  const hash = await hashPassword(password)
  // Anyone can sign up while the password is typed, so the write touches only
  // the reader the lookup found, or creates one only if the name is still free.
  const reader = await sql.begin(async (tx) => {
    if (!existing) {
      const [row] = await tx<{ name: string }[]>`
        INSERT INTO readers (name, password_hash)
        VALUES (${name}, ${hash})
        ON CONFLICT DO NOTHING
        RETURNING name
      `
      if (!row) {
        throw new Error(
          `Someone took the name ${name} while you were typing. Nothing was changed.`
        )
      }
      return { name: row.name, created: true }
    }
    const [row] = await tx<{ name: string }[]>`
      UPDATE readers SET password_hash = ${hash}
      WHERE id = ${existing.id}
      RETURNING name
    `
    if (!row) {
      throw new Error(
        `${name} was deleted while you were typing. Nothing was changed.`
      )
    }
    await tx`DELETE FROM sessions WHERE reader_id = ${existing.id}`
    return { name: row.name, created: false }
  })
  console.log(`${reader.created ? "Created" : "Updated"} ${reader.name}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await sql.end()
}
