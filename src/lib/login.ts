import type { Db } from "./db/client"
import { verifyLogin } from "./password"
import { FailureLimiter } from "./rate-limit"
import { findLogin, findReaderByName, type Reader } from "./readers"

export type LoginBy = "email" | "name"

export type LoginCheck =
  { reader: Reader } | { refused: "limited" | "mismatch" }

const byTyped = new FailureLimiter()
const byReader = new FailureLimiter()
const byClient = new FailureLimiter(50)

function typedKey(client: string, by: LoginBy, typed: string): string {
  return `${by}|${client}|${typed.trim().toLowerCase()}`
}

function readerKey(client: string, readerId: number): string {
  return `${client}|${readerId}`
}

// The one way a password signs a reader in or gets them a link. Three counts,
// each per client: what was typed, the reader it found, and everything. The
// first and last are checked before the slow hash. The reader's own count
// keeps the two forms from giving five guesses each, and is refused as a
// mismatch: "limited" would tell which name an address belongs to.
export async function checkLogin(
  db: Db,
  {
    client,
    by,
    typed,
    password,
  }: { client: string; by: LoginBy; typed: string; password: string }
): Promise<LoginCheck> {
  const key = typedKey(client, by, typed)
  if (byTyped.isBlocked(key) || !byClient.attempt(client)) {
    return { refused: "limited" }
  }
  byTyped.recordFailure(key)
  const found = await (by === "email" ? findLogin : findReaderByName)(db, typed)
  const allowed =
    found !== null && byReader.attempt(readerKey(client, found.id))
  const matches = await verifyLogin(password, found?.passwordHash ?? null)
  if (!found || !allowed || !matches) return { refused: "mismatch" }
  byTyped.reset(key)
  byReader.reset(readerKey(client, found.id))
  byClient.forgive(client)
  return { reader: { id: found.id, name: found.name } }
}

// For a reader who used a mailed link: their wrong guesses before it are the
// usual road there, so this client's counts of them go.
export function forgiveLogin(
  client: string,
  reader: Reader,
  email: string | null
): void {
  if (email) byTyped.reset(typedKey(client, "email", email))
  byTyped.reset(typedKey(client, "name", reader.name))
  byReader.reset(readerKey(client, reader.id))
}
