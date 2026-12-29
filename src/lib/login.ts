import type { Db } from "./db/client"
import { verifyLogin } from "./password"
import { FailureLimiter } from "./rate-limit"
import { findLogin, findUnconfirmedLogin, type Reader } from "./readers"

export type LoginBy = "email" | "name"

export type LoginCheck =
  { reader: Reader } | { refused: "limited" | "mismatch" }

const byTyped = new FailureLimiter()
const byClient = new FailureLimiter(50)

function typedKey(client: string, by: LoginBy, typed: string): string {
  return `${by}|${client}|${typed.trim().toLowerCase()}`
}

// The one way a password signs a reader in or gets them a link. Attempts count
// against what was typed and against the client, before the slow hash, and a
// success is taken back. A reader is found by one of the two forms only: by
// email once they have confirmed one, and by name until then.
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
  const found = await (by === "email" ? findLogin : findUnconfirmedLogin)(
    db,
    typed
  )
  const matches = await verifyLogin(password, found?.passwordHash ?? null)
  if (!found || !matches) return { refused: "mismatch" }
  byTyped.reset(key)
  byClient.forgive(client)
  return { reader: { id: found.id, name: found.name } }
}

// For a reader who used a mailed link: wrong guesses are the usual road there,
// so this client's count of them goes.
export function forgiveLogin(client: string, email: string): void {
  byTyped.reset(typedKey(client, "email", email))
}
