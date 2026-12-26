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

  it("leaves out results that do not match what was typed", () => {
    const list = [
      book("a", "Yours Truly"),
      paper("p", "Chapters in multi-volume works"),
    ]
    expect(fallbackOrder("meant to be yours", list)).toEqual([])
  })

  it("leaves out a shorter title that only starts the typed one", () => {
    const list = [{ ...book("a", "It"), creators: "Stephen King" }]
    expect(fallbackOrder("it ends with us", list)).toEqual([])
    expect(fallbackOrder("it stephen king", list)).toHaveLength(1)
  })

  it("matches across accents, punctuation and half-typed words", () => {
    const list = [
      { ...book("a", "Les Misérables"), creators: "Victor Hugo" },
      book("b", "Spider-Man"),
    ]
    const ids = (query: string) =>
      fallbackOrder(query, list).map((item) => item.id)
    expect(ids("les miserables hu")).toEqual(["a"])
    expect(ids("spider man")).toEqual(["b"])
  })

  it("shares the slots between catalogs when matches are equally good", () => {
    const list = [
      ...Array.from({ length: 5 }, (_, i) => book(`b${i}`, `Zzz ${i}`)),
      paper("p0", "Zzz 5"),
      paper("p1", "Zzz 6"),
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
