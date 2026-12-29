import { readerForApiKey } from "./api-keys"
import { getDb } from "./db/client"
import { API_WINDOW_SECONDS, apiLimiter } from "./rate-limit"
import type { Reader } from "./readers"

const HEADERS = { "Cache-Control": "private, no-store" }

export function answer(
  body: object,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return Response.json(body, { status, headers: { ...HEADERS, ...headers } })
}

export function refuse(
  status: number,
  error: string,
  headers: Record<string, string> = {}
): Response {
  return answer({ error }, status, headers)
}

export function noEntry(): Response {
  return refuse(404, "There is no such entry.")
}

// The first thing every API route does. Only a key counts, never the session
// cookie, so another site cannot make a signed-in browser call the API.
export async function admit(
  request: Request,
  needs: "read" | "write"
): Promise<{ reader: Reader } | { refused: Response }> {
  const header = request.headers.get("authorization") ?? ""
  const key = /^Bearer +(\S+)$/i.exec(header)?.[1]
  const found = key ? await readerForApiKey(getDb(), key) : null
  if (!found) {
    return {
      refused: refuse(401, "Send an API key as a bearer token.", {
        "WWW-Authenticate": "Bearer",
      }),
    }
  }
  if (!apiLimiter.attempt(String(found.reader.id))) {
    return {
      refused: refuse(429, "Too many requests. Try again in a few minutes.", {
        "Retry-After": String(API_WINDOW_SECONDS),
      }),
    }
  }
  if (needs === "write" && !found.canWrite) {
    return { refused: refuse(403, "This key is read-only.") }
  }
  return { reader: found.reader }
}

// Null for a body that is not JSON, which is refused like any other that is
// not an object.
export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text()
  try {
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}
