import { describe, expect, it } from "vitest"

import { fallbackOrder } from "./rank"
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

describe("fallbackOrder with more than a title", () => {
  const paper = (id: string, title: string, creators = "") =>
    candidate({ id, source: "crossref", kind: "paper", title, creators })

  it("ranks a title typed with its author above loose matches", () => {
    const list = [
      ...Array.from({ length: 5 }, (_, i) => book(`b${i}`, `Herbert ${i}`)),
      paper("p", "Dune", "Frank Herbert"),
    ]
    expect(fallbackOrder("dune frank herbert", list)[0].id).toBe("p")
  })

  it("shares the slots between catalogs when nothing matches", () => {
    const list = [
      ...Array.from({ length: 5 }, (_, i) => book(`b${i}`, `Book ${i}`)),
      paper("p0", "Paper 0"),
      paper("p1", "Paper 1"),
    ]
    expect(fallbackOrder("zzz", list).map((item) => item.id)).toEqual([
      "b0",
      "p0",
      "b1",
      "p1",
      "b2",
    ])
  })
})
