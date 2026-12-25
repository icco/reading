import { describe, expect, it } from "vitest"

import { emptyWork, valuesOfWork, workValues } from "./work-form"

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
