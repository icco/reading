import type { NextRequest } from "next/server"

import { currentReader } from "@/lib/auth"
import {
  isCached,
  type Mode,
  normalizeQuery,
  suggest,
} from "@/lib/lookup/lookup"
import { lookupLimiter } from "@/lib/rate-limit"

const headers = { "Cache-Control": "private, no-store" }

function answer(body: object, status = 200) {
  return Response.json(body, { status, headers })
}

export async function GET(request: NextRequest) {
  const reader = await currentReader()
  if (!reader) return answer({ error: "Sign in first." }, 401)
  const params = request.nextUrl.searchParams
  const query = normalizeQuery(params.get("q"))
  if (!query) return answer({ error: "Type at least 3 characters." }, 400)
  const mode: Mode = params.get("fanfic") === "1" ? "fanfic" : "catalog"
  if (!isCached(mode, query) && !lookupLimiter.attempt(String(reader.id))) {
    return answer(
      { error: "Too many lookups, try again in a few minutes." },
      429
    )
  }
  const suggestions = await suggest(mode, query, { signal: request.signal })
  return answer({ suggestions })
}
