import { describe, expect, it, vi } from "vitest"

import { isCached, normalizeQuery, suggest } from "./lookup"
import { type Candidate, candidate, type Source } from "./types"

const book = (id: string, title: string) =>
  candidate({ id, source: "openlibrary", kind: "book", title })
const paper = (id: string, title: string) =>
  candidate({ id, source: "crossref", kind: "paper", title })

function source(results: Candidate[] | null) {
  return vi.fn<Source>(async () => results)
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

describe("suggest", () => {
  it("merges every source, sharing slots between them", async () => {
    const sources = [
      source([book("b1", "Children of Dune"), book("b2", "Dune")]),
      source([paper("p1", "Ecology of Dune")]),
    ]
    const found = await suggest("dune", {
      sources,
    })
    expect(found.map((item) => item.id)).toEqual(["b2", "b1", "p1"])
    const exact = await suggest("Dune M", {
      sources: [source([book("x", "The Dune Man"), book("y", "Dune M")])],
    })
    expect(exact.map((item) => item.id)).toEqual(["y", "x"])
  })

  it("keeps the other sources when one fails, and does not cache", async () => {
    const working = source([book("b1", "Partial")])
    const sources = [working, source(null)]
    const found = await suggest("partial", { sources })
    expect(found.map((item) => item.id)).toEqual(["b1"])
    expect(isCached("partial")).toBe(false)
    await suggest("partial", { sources })
    expect(working).toHaveBeenCalledTimes(2)
  })

  it("answers a repeated query from the cache, in any case or spacing", async () => {
    const only = source([book("b1", "Cached Query")])
    await suggest("cached query", { sources: [only] })
    expect(isCached("CACHED QUERY")).toBe(true)
    const again = await suggest("Cached Query", {
      sources: [only],
    })
    expect(again.map((item) => item.id)).toEqual(["b1"])
    expect(only).toHaveBeenCalledTimes(1)
  })

  it("forgets the cache after ten minutes", async () => {
    const only = source([])
    await suggest("old query", { sources: [only], now: 0 })
    expect(isCached("old query", 599_999)).toBe(true)
    expect(isCached("old query", 600_000)).toBe(false)
  })
})

describe("suggest, duplicate work", () => {
  it("keeps one suggestion per DOI across catalogs", async () => {
    const crossref = candidate({
      id: "crossref:10.1/A",
      source: "crossref",
      kind: "paper",
      title: "Same Paper Dedupe",
      doi: "10.1/A",
    })
    const openalex = {
      ...crossref,
      id: "openalex:W1",
      source: "openalex" as const,
      doi: " 10.1/a ",
    }
    const found = await suggest("same paper dedupe", {
      sources: [source([crossref]), source([openalex])],
    })
    expect(found.map((item) => item.id)).toEqual(["crossref:10.1/A"])
  })
})
