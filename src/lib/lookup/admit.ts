import { FailureLimiter, lookupLimiter } from "../rate-limit"
import { isCached, type Mode } from "./lookup"

// Keeps fanfic searches inside the 5,000 free web searches a month Gemini gets.
const fanficForSite = new FailureLimiter(150, 86_400_000)

export type Admission = "ok" | "limited" | "no-fanfic"

export function isCrossSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site")
  return site !== null && site !== "same-origin" && site !== "none"
}

// A reader over the limit is refused whether or not the query is cached, so
// the answer never shows what other readers searched for.
export function admitLookup(
  mode: Mode,
  query: string,
  readerId: number,
  now = Date.now()
): Admission {
  const reader = String(readerId)
  if (lookupLimiter.isBlocked(reader, now)) return "limited"
  if (isCached(mode, query, now)) return "ok"
  lookupLimiter.recordFailure(reader, now)
  if (mode === "fanfic" && !fanficForSite.attempt("site", now)) {
    return "no-fanfic"
  }
  return "ok"
}
