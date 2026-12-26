import { describe, expect, it, vi } from "vitest"

import type { Gemini } from "./gemini"
import { isCached, normalizeQuery, suggest } from "./lookup"
import { type Candidate, candidate, type Source } from "./types"

const book = (id: string, title: string) =>
  candidate({ id, source: "openlibrary", kind: "book", title })
const paper = (id: string, title: string) =>
  candidate({ id, source: "crossref", kind: "paper", title })

function source(results: Candidate[] | null) {
  return vi.fn<Source>(async () => results)
}

function gemini(findFanfic: Gemini["findFanfic"]): Gemini {
  return { findFanfic: vi.fn(findFanfic) }
}

describe("normalizeQuery", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeQuery("  du   ne ")).toBe("du ne")
  })

  it("refuses queries outside 3 to 300 characters", () => {
    expect(normalizeQuery("du")).toBeNull()
    expect(normalizeQuery("x".repeat(301))).toBeNull()
    expect(normalizeQuery("x".repeat(300))).toBe("x".repeat(300))
    expect(normalizeQuery(null)).toBeNull()
  })
})

describe("suggest in catalog mode", () => {
  it("merges every source, sharing slots between them", async () => {
    const sources = [
      source([book("b1", "Children of Dune"), book("b2", "Dune")]),
      source([paper("p1", "Dune ecology")]),
    ]
    const found = await suggest("catalog", "dune merge", {
      sources,
      gemini: null,
    })
    expect(found.map((item) => item.id)).toEqual(["b2", "b1", "p1"])
    const exact = await suggest("catalog", "Dune", {
      sources: [source([book("x", "Dune Messiah"), book("y", "Dune")])],
      gemini: null,
    })
    expect(exact.map((item) => item.id)).toEqual(["y", "x"])
  })

  it("keeps the other sources when one fails, and does not cache", async () => {
    const working = source([book("b1", "Partial")])
    const sources = [working, source(null)]
    const found = await suggest("catalog", "partial", { sources, gemini: null })
    expect(found.map((item) => item.id)).toEqual(["b1"])
    expect(isCached("catalog", "partial")).toBe(false)
    await suggest("catalog", "partial", { sources, gemini: null })
    expect(working).toHaveBeenCalledTimes(2)
  })

  it("answers a repeated query from the cache, in any case or spacing", async () => {
    const only = source([book("b1", "Cached")])
    await suggest("catalog", "cached query", { sources: [only], gemini: null })
    expect(isCached("catalog", "CACHED QUERY")).toBe(true)
    const again = await suggest("catalog", "Cached Query", {
      sources: [only],
      gemini: null,
    })
    expect(again.map((item) => item.id)).toEqual(["b1"])
    expect(only).toHaveBeenCalledTimes(1)
  })

  it("forgets the cache after ten minutes", async () => {
    const only = source([])
    await suggest("catalog", "old query", { sources: [only], now: 0 })
    expect(isCached("catalog", "old query", 599_999)).toBe(true)
    expect(isCached("catalog", "old query", 600_000)).toBe(false)
  })

  it("never asks Gemini", async () => {
    const ai = gemini(async () => [])
    await suggest("catalog", "no ai here", {
      sources: [source([])],
      gemini: ai,
    })
    expect(ai.findFanfic).not.toHaveBeenCalled()
  })
})

describe("suggest in fanfic mode", () => {
  const fic = candidate({
    id: "web:1",
    source: "web",
    kind: "fanfic",
    title: "Fic",
  })

  it("asks only Gemini", async () => {
    const catalog = source([book("b1", "Fic")])
    const found = await suggest("fanfic", "a fic", {
      sources: [catalog],
      gemini: gemini(async () => [fic]),
    })
    expect(found).toEqual([fic])
    expect(catalog).not.toHaveBeenCalled()
  })

  it("finds nothing without Gemini", async () => {
    expect(await suggest("fanfic", "no key", { gemini: null })).toEqual([])
  })

  it("finds nothing when Gemini fails, and does not cache it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const ai = gemini(async () => {
      throw new Error("gateway down")
    })
    expect(await suggest("fanfic", "broken", { gemini: ai })).toEqual([])
    expect(isCached("fanfic", "broken")).toBe(false)
  })

  it("does not log a search the reader cancelled", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    logged.mockClear()
    const cancelled = new AbortController()
    cancelled.abort()
    const ai = gemini(async () => {
      throw new DOMException("aborted", "AbortError")
    })
    await suggest("fanfic", "cancelled", {
      gemini: ai,
      signal: cancelled.signal,
    })
    expect(logged).not.toHaveBeenCalled()
  })

  it("caches apart from catalog mode", async () => {
    await suggest("fanfic", "two modes", { gemini: gemini(async () => [fic]) })
    expect(isCached("fanfic", "two modes")).toBe(true)
    expect(isCached("catalog", "two modes")).toBe(false)
  })
})

describe("suggest, paid and duplicate work", () => {
  it("keeps one suggestion per DOI across catalogs", async () => {
    const crossref = candidate({
      id: "crossref:10.1/A",
      source: "crossref",
      kind: "paper",
      title: "Same Paper",
      doi: "10.1/A",
    })
    const openalex = {
      ...crossref,
      id: "openalex:W1",
      source: "openalex" as const,
      doi: " 10.1/a ",
    }
    const found = await suggest("catalog", "same paper dedupe", {
      sources: [source([crossref]), source([openalex])],
    })
    expect(found.map((item) => item.id)).toEqual(["crossref:10.1/A"])
  })

  it("lets a started fanfic search finish and caches it when the reader moves on", async () => {
    const fic = candidate({
      id: "web:2",
      source: "web",
      kind: "fanfic",
      title: "Kept",
    })
    const signals: AbortSignal[] = []
    const ai = gemini(async (_query, signal) => {
      signals.push(signal)
      return [fic]
    })
    const moved = new AbortController()
    const searching = suggest("fanfic", "moved on", {
      gemini: ai,
      signal: moved.signal,
    })
    moved.abort()
    await searching
    expect(signals[0].aborted).toBe(false)
    expect(isCached("fanfic", "moved on")).toBe(true)
  })
})

describe("suggest, fanfic searches in flight", () => {
  const fic = candidate({
    id: "web:3",
    source: "web",
    kind: "fanfic",
    title: "Shared",
  })

  it("shares one running search between identical queries", async () => {
    let finish: (found: Candidate[]) => void = () => {}
    const ai = gemini(
      () => new Promise<Candidate[]>((resolve) => (finish = resolve))
    )
    const first = suggest("fanfic", "in flight", { gemini: ai })
    expect(isCached("fanfic", "IN FLIGHT")).toBe(true)
    const second = suggest("fanfic", "in flight", { gemini: ai })
    finish([fic])
    expect(await first).toEqual([fic])
    expect(await second).toEqual([fic])
    expect(ai.findFanfic).toHaveBeenCalledTimes(1)
  })

  it("does not start a search the reader already cancelled", async () => {
    const ai = gemini(async () => [fic])
    const cancelled = new AbortController()
    cancelled.abort()
    expect(
      await suggest("fanfic", "never started", {
        gemini: ai,
        signal: cancelled.signal,
      })
    ).toEqual([])
    expect(ai.findFanfic).not.toHaveBeenCalled()
    expect(isCached("fanfic", "never started")).toBe(false)
  })
})
