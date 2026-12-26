import { TtlCache } from "./cache"
import { fallbackOrder } from "./rank"
import { catalogSources } from "./sources"
import type { Candidate, Source } from "./types"

const cache = new TtlCache<Candidate[]>(600_000, 500)

function cacheKey(query: string): string {
  return query.toLowerCase().replace(/\s+/g, " ").trim()
}

export function normalizeQuery(raw: string | null): string | null {
  const query = (raw ?? "").replace(/\s+/g, " ").trim()
  return query.length >= 3 && query.length <= 300 ? query : null
}

export function isCached(query: string, now = Date.now()) {
  return cache.get(cacheKey(query), now) !== undefined
}

let defaults: Source[] | undefined

function fromEnv() {
  defaults ??= catalogSources()
  return defaults
}

async function searchCatalogs(
  query: string,
  sources: Source[],
  signal: AbortSignal
): Promise<{ found: Candidate[]; complete: boolean }> {
  const results = await Promise.all(
    sources.map((source) => source(query, signal))
  )
  const dois = new Set<string>()
  const unique = results
    .flatMap((result) => result ?? [])
    .filter((item) => {
      const doi = item.doi?.trim().toLowerCase()
      if (!doi) return true
      if (dois.has(doi)) return false
      dois.add(doi)
      return true
    })
  return {
    found: fallbackOrder(query, unique),
    complete: results.every((result) => result !== null),
  }
}

export async function suggest(
  query: string,
  deps: { sources?: Source[]; now?: number; signal?: AbortSignal } = {}
): Promise<Candidate[]> {
  const now = deps.now ?? Date.now()
  const key = cacheKey(query)
  const cached = cache.get(key, now)
  if (cached) return cached
  const { found, complete } = await searchCatalogs(
    query,
    deps.sources ?? fromEnv(),
    deps.signal ?? new AbortController().signal
  )
  if (complete) cache.set(key, found, now)
  return found
}
