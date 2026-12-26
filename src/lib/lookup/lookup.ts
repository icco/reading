import { TtlCache } from "./cache"
import { type Gemini, geminiFromEnv } from "./gemini"
import { fallbackOrder } from "./rank"
import { catalogSources } from "./sources"
import type { Candidate, Source } from "./types"

export type Mode = "catalog" | "fanfic"

const FANFIC_TIMEOUT_MS = 15_000

const cache = new TtlCache<Candidate[]>(600_000, 500)

// Paid fanfic searches still running, so a repeated query joins one instead of paying twice.
const running = new Map<string, Promise<Candidate[]>>()

function cacheKey(mode: Mode, query: string): string {
  return `${mode}:${query.toLowerCase().replace(/\s+/g, " ").trim()}`
}

export function normalizeQuery(raw: string | null): string | null {
  const query = (raw ?? "").replace(/\s+/g, " ").trim()
  return query.length >= 3 && query.length <= 300 ? query : null
}

export function isCached(mode: Mode, query: string, now = Date.now()) {
  const key = cacheKey(mode, query)
  return running.has(key) || cache.get(key, now) !== undefined
}

let defaults: { sources: Source[]; gemini: Gemini | null } | undefined

function fromEnv() {
  defaults ??= { sources: catalogSources(), gemini: geminiFromEnv() }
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

async function searchFanfic(
  query: string,
  gemini: Gemini | null,
  signal: AbortSignal
): Promise<{ found: Candidate[]; complete: boolean }> {
  if (!gemini) return { found: [], complete: true }
  try {
    // Gemini bills a started call even if it is cancelled, so it runs to the end and is cached.
    const found = await gemini.findFanfic(
      query,
      AbortSignal.timeout(FANFIC_TIMEOUT_MS)
    )
    return { found, complete: true }
  } catch (error) {
    if (!signal.aborted) console.error("Lookup fanfic search failed:", error)
    return { found: [], complete: false }
  }
}

export async function suggest(
  mode: Mode,
  query: string,
  deps: {
    sources?: Source[]
    gemini?: Gemini | null
    now?: number
    signal?: AbortSignal
  } = {}
): Promise<Candidate[]> {
  const now = deps.now ?? Date.now()
  const key = cacheKey(mode, query)
  const cached = cache.get(key, now)
  if (cached) return cached
  const signal = deps.signal ?? new AbortController().signal
  if (mode === "catalog") {
    const { found, complete } = await searchCatalogs(
      query,
      deps.sources ?? fromEnv().sources,
      signal
    )
    if (complete) cache.set(key, found, now)
    return found
  }
  const joined = running.get(key)
  if (joined) return joined
  if (signal.aborted) return []
  const search = searchFanfic(
    query,
    deps.gemini === undefined ? fromEnv().gemini : deps.gemini,
    signal
  )
    .then(({ found, complete }) => {
      if (complete) cache.set(key, found, now)
      return found
    })
    .finally(() => running.delete(key))
  running.set(key, search)
  return search
}
