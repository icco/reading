import { describe, expect, it } from "vitest"

import { candidate } from "./lookup/types"
import {
  emptyWork,
  valuesOfCandidate,
  valuesOfWork,
  workValues,
} from "./work-form"

describe("values of a suggestion", () => {
  it("fill every field and finish on the given day", () => {
    const fic = candidate({
      id: "web:1",
      source: "web",
      kind: "fanfic",
      title: "A Fic",
      creators: "alice, bob",
      url: "https://archiveofourown.org/works/1",
      fandom: "Lovelace & Babbage",
      wordCount: 52000,
      year: 2020,
    })
    expect(valuesOfCandidate(fic, "2026-12-26")).toEqual({
      kind: "fanfic",
      title: "A Fic",
      creators: "alice, bob",
      url: "https://archiveofourown.org/works/1",
      isbn: "",
      venue: "",
      doi: "",
      fandom: "Lovelace & Babbage",
      wordCount: "52000",
      startedOn: "",
      finishedOn: "2026-12-26",
    })
  })

  it("stay within what the form saves, but never cut identifiers", () => {
    const long = candidate({
      id: "crossref:x",
      source: "crossref",
      kind: "paper",
      title: "t".repeat(600),
      creators: "a".repeat(600),
      venue: "v".repeat(250),
      fandom: "f".repeat(250),
      doi: `10.1/${"d".repeat(300)}`,
    })
    const values = valuesOfCandidate(long, "2026-12-26")
    expect(values.title).toHaveLength(500)
    expect(values.creators).toHaveLength(500)
    expect(values.venue).toHaveLength(200)
    expect(values.fandom).toHaveLength(200)
    expect(values.doi).toBe(long.doi)
  })

  it("keep the bare DOI and venue of a paper", () => {
    const paper = candidate({
      id: "crossref:10.1/x",
      source: "crossref",
      kind: "paper",
      title: "On Engines",
      venue: "Notes",
      doi: "10.1/x",
    })
    expect(valuesOfCandidate(paper, "2026-01-02")).toMatchObject({
      kind: "paper",
      venue: "Notes",
      doi: "10.1/x",
      url: "",
      wordCount: "",
    })
  })
})

describe("work form values", () => {
  it("start as an empty book", () => {
    expect(emptyWork()).toEqual({
      kind: "book",
      title: "",
      creators: "",
      url: "",
      isbn: "",
      venue: "",
      doi: "",
      fandom: "",
      wordCount: "",
      startedOn: "",
      finishedOn: "",
    })
  })

  it("come back from a submitted form as typed", () => {
    const form = new FormData()
    form.set("kind", "fanfic")
    form.set("title", "   ")
    form.set("fandom", "Earthsea")
    form.set("finishedOn", "2025-12-31")
    form.set("unknown", "dropped")
    form.set("url", new Blob(["x"]))
    expect(workValues(form)).toEqual({
      ...emptyWork(),
      kind: "fanfic",
      title: "   ",
      fandom: "Earthsea",
      finishedOn: "2025-12-31",
    })
  })

  it("come from a stored work for editing", () => {
    expect(
      valuesOfWork({
        kind: "fanfic",
        title: "A Fic About Tea",
        creators: "teapot",
        url: "https://example.com/fic",
        isbn: null,
        venue: null,
        doi: null,
        fandom: "Earthsea",
        wordCount: 12000,
      })
    ).toEqual({
      ...emptyWork(),
      kind: "fanfic",
      title: "A Fic About Tea",
      creators: "teapot",
      url: "https://example.com/fic",
      fandom: "Earthsea",
      wordCount: "12000",
    })
  })
})
