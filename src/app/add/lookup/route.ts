import type { NextRequest } from "next/server"

import { currentReader } from "@/lib/auth"
import { admitLookup, isCrossSite } from "@/lib/lookup/admit"
import { normalizeQuery, suggest } from "@/lib/lookup/lookup"

const headers = { "Cache-Control": "private, no-store" }

function answer(body: object, status = 200) {
  return Response.json(body, { status, headers })
}

export async function GET(request: NextRequest) {
  if (isCrossSite(request.headers)) {
    return answer({ error: "Look things up from the Add page." }, 403)
  }
  const reader = await currentReader()
  if (!reader) return answer({ error: "Sign in first." }, 401)
  const query = normalizeQuery(request.nextUrl.searchParams.get("q"))
  if (!query) return answer({ error: "Type at least 3 characters." }, 400)
  if (admitLookup(query, reader.id) === "limited") {
    return answer(
      { error: "Too many lookups, try again in a few minutes." },
      429
    )
  }
  const suggestions = await suggest(query, { signal: request.signal })
  return answer({ suggestions })
}
