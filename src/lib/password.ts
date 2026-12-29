import { argon2, randomBytes, timingSafeEqual } from "node:crypto"

export const MIN_PASSWORD_LENGTH = 12
export const MAX_PASSWORD_LENGTH = 1000

interface Cost {
  memory: number
  passes: number
  parallelism: number
}

// OWASP's minimum for Argon2id: 19 MiB, two passes, one lane.
const COST: Cost = { memory: 19456, passes: 2, parallelism: 1 }
const SALT_BYTES = 16
const TAG_BYTES = 32
const MAX_MEMORY = 1048576
const FORMAT =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,3}),p=(\d{1,3})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/

function derive(
  password: string,
  salt: Buffer,
  tagLength: number,
  cost: Cost
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      { message: password, nonce: salt, tagLength, ...cost },
      (error, key) => (error ? reject(error) : resolve(key))
    )
  })
}

function encode(bytes: Buffer): string {
  return bytes.toString("base64").replace(/=+$/, "")
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const key = await derive(password, salt, TAG_BYTES, COST)
  const { memory, passes, parallelism } = COST
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${encode(salt)}$${encode(key)}`
}

export async function verifyPassword(
  password: string,
  stored: string
): Promise<boolean> {
  const match = FORMAT.exec(stored)
  if (!match) return false
  const cost: Cost = {
    memory: Number(match[1]),
    passes: Number(match[2]),
    parallelism: Number(match[3]),
  }
  const salt = Buffer.from(match[4], "base64")
  const expected = Buffer.from(match[5], "base64")
  const valid =
    cost.parallelism >= 1 &&
    cost.passes >= 1 &&
    cost.memory >= 8 * cost.parallelism &&
    cost.memory <= MAX_MEMORY &&
    salt.length >= 8 &&
    expected.length >= 4
  if (!valid) return false
  const key = await derive(password, salt, expected.length, cost)
  return timingSafeEqual(key, expected)
}

// Matches no password. It has the cost of a real hash.
const NOBODY = `$argon2id$v=19$m=${COST.memory},t=${COST.passes},p=${COST.parallelism}$${encode(Buffer.alloc(SALT_BYTES))}$${encode(Buffer.alloc(TAG_BYTES))}`

// Null stands for a reader who does not exist. That takes as long as a wrong
// password, so the time does not tell whether an address has an account.
export async function verifyLogin(
  password: string,
  stored: string | null
): Promise<boolean> {
  if (password.length > MAX_PASSWORD_LENGTH) return false
  const matches = await verifyPassword(password, stored ?? NOBODY)
  return matches && stored !== null
}
