import { lookupLimiter } from "../rate-limit"
import { isCached } from "./lookup"

export type Admission = "ok" | "limited"

export function isCrossSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site")
  return site !== null && site !== "same-origin" && site !== "none"
}

// A reader over the limit is refused whether or not the query is cached, so
// the answer never shows what other readers searched for.
export function admitLookup(
  query: string,
  readerId: number,
  now = Date.now()
): Admission {
  const reader = String(readerId)
  if (lookupLimiter.isBlocked(reader, now)) return "limited"
  if (isCached(query, now)) return "ok"
  lookupLimiter.recordFailure(reader, now)
  return "ok"
}
