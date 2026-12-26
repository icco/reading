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
