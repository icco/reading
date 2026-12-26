import { describe, expect, it } from "vitest"

import { applyRanking, fallbackOrder } from "./rank"
import { candidate } from "./types"

const book = (id: string, title: string) =>
  candidate({ id, source: "openlibrary", kind: "book", title })

describe("fallbackOrder", () => {
  it("puts exact titles first, then prefixes, then the rest in order", () => {
    const list = [
      book("a", "Children of Dune"),
      book("b", "Dune Messiah"),
      book("c", "Dune!"),
      book("d", "God Emperor of Dune"),
    ]
    expect(fallbackOrder("dune", list).map((item) => item.id)).toEqual([
      "c",
      "b",
      "a",
      "d",
    ])
  })

  it("keeps at most five", () => {
    const list = Array.from({ length: 8 }, (_, i) => book(`${i}`, `Book ${i}`))
    expect(fallbackOrder("book", list)).toHaveLength(5)
  })
})

describe("applyRanking", () => {
  const list = [
    book("a", "One"),
    book("b", "Two"),
    candidate({ id: "c", source: "crossref", kind: "paper", title: "Three" }),
  ]

  it("follows the given order and drops unknown or repeated ids", () => {
    const ranked = applyRanking(list, [
      { id: "c" },
      { id: "zzz" },
      { id: "a" },
      { id: "c" },
    ])
    expect(ranked.map((item) => item.id)).toEqual(["c", "a"])
  })

  it("changes only the kind, and only to a real one", () => {
    const [first, second] = applyRanking(list, [
      { id: "a", kind: "fanfic" },
      { id: "b", kind: "poem" },
    ])
    expect(first).toEqual({ ...list[0], kind: "fanfic" })
    expect(second).toEqual(list[1])
  })

  it("keeps at most five", () => {
    const many = Array.from({ length: 8 }, (_, i) => book(`${i}`, `B${i}`))
    const ranked = applyRanking(
      many,
      many.map((item) => ({ id: item.id }))
    )
    expect(ranked).toHaveLength(5)
  })

  it("gives nothing when no id is known", () => {
    expect(applyRanking(list, [{ id: "x" }])).toEqual([])
  })
})
