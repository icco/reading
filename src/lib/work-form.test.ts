import { describe, expect, it } from "vitest"

import { candidate } from "./lookup/types"
import {
  emptyWork,
  valuesOfCandidate,
  valuesOfEntry,
  workValues,
} from "./work-form"

describe("values of a suggestion", () => {
  it("fill every field and finish on the given day", () => {
    const book = candidate({
      id: "openlibrary:1",
      source: "openlibrary",
      title: "A Book",
      creators: "alice, bob",
      url: "https://openlibrary.org/works/1",
      isbn: "9780060503970",
      venue: "Notes",
      doi: "10.1/x",
      year: 2020,
    })
    expect(valuesOfCandidate(book, "2026-12-26")).toEqual({
      title: "A Book",
      creators: "alice, bob",
      url: "https://openlibrary.org/works/1",
      isbn: "9780060503970",
      venue: "Notes",
      doi: "10.1/x",
      fandom: "",
      wordCount: "",
      startedOn: "",
      finishedOn: "2026-12-26",
      notes: "",
      notesPublic: "",
    })
  })

  it("stay within what the form saves, but never cut identifiers", () => {
    const long = candidate({
      id: "crossref:x",
      source: "crossref",
      title: "t".repeat(600),
      creators: "a".repeat(600),
      venue: "v".repeat(250),
      doi: `10.1/${"d".repeat(300)}`,
    })
    const values = valuesOfCandidate(long, "2026-12-26")
    expect(values.title).toHaveLength(500)
    expect(values.creators).toHaveLength(500)
    expect(values.venue).toHaveLength(200)
    expect(values.doi).toBe(long.doi)
  })

  it("keep the bare DOI and venue of a paper", () => {
    const paper = candidate({
      id: "crossref:10.1/x",
      source: "crossref",
      title: "On Engines",
      venue: "Notes",
      doi: "10.1/x",
    })
    expect(valuesOfCandidate(paper, "2026-01-02")).toMatchObject({
      venue: "Notes",
      doi: "10.1/x",
      url: "",
      wordCount: "",
    })
  })
})

describe("work form values", () => {
  it("start empty", () => {
    expect(emptyWork()).toEqual({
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
      notes: "",
      notesPublic: "",
    })
  })

  it("come back from a submitted form as typed", () => {
    const form = new FormData()
    form.set("title", "   ")
    form.set("fandom", "Earthsea")
    form.set("finishedOn", "2025-12-31")
    form.set("unknown", "dropped")
    form.set("url", new Blob(["x"]))
    expect(workValues(form)).toEqual({
      ...emptyWork(),
      title: "   ",
      fandom: "Earthsea",
      finishedOn: "2025-12-31",
    })
  })

  it("come from a stored entry for editing", () => {
    expect(
      valuesOfEntry({
        title: "A Fic About Tea",
        creators: "teapot",
        url: "https://example.com/fic",
        isbn: null,
        venue: null,
        doi: null,
        fandom: "Earthsea",
        wordCount: 12000,
        startedOn: null,
        finishedOn: "2025-12-31",
        notes: "Tea.",
        notesPublic: true,
      })
    ).toEqual({
      ...emptyWork(),
      title: "A Fic About Tea",
      creators: "teapot",
      url: "https://example.com/fic",
      fandom: "Earthsea",
      wordCount: "12000",
      finishedOn: "2025-12-31",
      notes: "Tea.",
      notesPublic: "true",
    })
  })
})
