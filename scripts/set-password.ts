import { createInterface } from "node:readline"

import postgres from "postgres"

import { EMAIL_RULE, parseEmailAddress } from "../src/lib/email-address.ts"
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

const UNIQUE_VIOLATION = "23505"

const name = (process.argv[2] ?? "").trim()
if (!name) {
  fail(
    "Usage: set-password <name> [email]\nCreates the reader or replaces their password, read from standard input. An address counts as confirmed; creating a reader needs one."
  )
}
const given = process.argv[3]
const email = given === undefined ? null : parseEmailAddress(given)
if (given !== undefined && email === null) fail(EMAIL_RULE)
const url = process.env.DATABASE_URL
if (!url) fail("DATABASE_URL is not set.")

const sql = postgres(url, { max: 1, onnotice: () => {} })
try {
  // The name rule is for new readers. A name from before it keeps working.
  const [existing] = await sql<{ id: number }[]>`
    SELECT id FROM readers WHERE lower(name) = lower(${name})
  `
  if (!existing && !isValidName(name)) throw new Error(NAME_RULE)
  if (!existing && email === null) {
    throw new Error(
      "Give an address to create a reader: set-password <name> <email>"
    )
  }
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
      // Only a name that was taken is passed over. An address that was
      // taken is an error, caught below.
      const [row] = await tx<{ name: string }[]>`
        INSERT INTO readers (name, password_hash, email)
        VALUES (${name}, ${hash}, ${email})
        ON CONFLICT (lower(name)) DO NOTHING
        RETURNING name
      `
      if (!row) {
        throw new Error(
          `Someone took the name ${name} while you were typing. Nothing was changed.`
        )
      }
      return { name: row.name, created: true, confirmed: true }
    }
    // A link waiting to be confirmed goes too: whoever asked for it knew the
    // old password. It is removed first, the order the site locks in.
    await tx`DELETE FROM email_tokens WHERE reader_id = ${existing.id}`
    const [row] = await tx<{ name: string; email: string | null }[]>`
      UPDATE readers
      SET password_hash = ${hash}, email = COALESCE(${email}, email)
      WHERE id = ${existing.id}
      RETURNING name, email
    `
    if (!row) {
      throw new Error(
        `${name} was deleted while you were typing. Nothing was changed.`
      )
    }
    await tx`DELETE FROM sessions WHERE reader_id = ${existing.id}`
    return { name: row.name, created: false, confirmed: row.email !== null }
  })
  console.log(`${reader.created ? "Created" : "Updated"} ${reader.name}`)
  if (!reader.confirmed) {
    console.error(
      `${reader.name} has no confirmed email address, so the site will ask for one at sign-in. To set it here: set-password ${reader.name} <email>`
    )
  }
} catch (error) {
  const taken =
    error instanceof postgres.PostgresError && error.code === UNIQUE_VIOLATION
  console.error(
    taken
      ? "That address belongs to another reader. Nothing was changed."
      : error instanceof Error
        ? error.message
        : error
  )
  process.exitCode = 1
} finally {
  await sql.end()
}
