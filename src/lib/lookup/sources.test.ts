import { afterEach, describe, expect, it, vi } from "vitest"

import crossref from "./fixtures/crossref.json"
import openalex from "./fixtures/openalex.json"
import openlibrary from "./fixtures/openlibrary.json"
import {
  catalogSources,
  parseCrossref,
  parseOpenAlex,
  parseOpenLibrary,
} from "./sources"

describe("parseOpenLibrary", () => {
  it("reads a book from a search result", () => {
    const [book] = parseOpenLibrary(openlibrary)
    expect(book).toEqual({
      id: "openlibrary:/works/OL59863W",
      source: "openlibrary",
      kind: "book",
      title: "The Dispossessed",
      creators: "Ursula K. Le Guin",
      url: "https://openlibrary.org/works/OL59863W",
      isbn: "9780060503970",
      venue: null,
      doi: null,
      fandom: null,
      wordCount: null,
      year: 1974,
      cover: "https://covers.openlibrary.org/b/id/6979680-M.jpg",
    })
  })

  it("takes the first ISBN when none is an ISBN-13", () => {
    const [book] = parseOpenLibrary({
      docs: [{ key: "/works/OL1W", title: "Old", isbn: ["0586038418"] }],
    })
    expect(book.isbn).toBe("0586038418")
  })

  it("leaves missing fields empty", () => {
    const [book] = parseOpenLibrary({
      docs: [{ key: "/works/OL1W", title: "Bare" }],
    })
    expect(book).toMatchObject({
      creators: "",
      isbn: null,
      year: null,
      cover: null,
      wordCount: null,
      fandom: null,
    })
  })

  it("skips records without a title and keeps the rest", () => {
    const books = parseOpenLibrary({
      docs: [{ key: "/works/OL1W" }, { key: "/works/OL2W", title: "Kept" }],
    })
    expect(books.map((book) => book.title)).toEqual(["Kept"])
  })

  it("gives nothing for a body of the wrong shape", () => {
    expect(parseOpenLibrary("nope")).toEqual([])
    expect(parseOpenLibrary({ docs: "nope" })).toEqual([])
  })
})

describe("parseCrossref", () => {
  it("reads a paper from a works result", () => {
    const [paper] = parseCrossref(crossref)
    expect(paper).toEqual({
      id: "crossref:10.1007/978-3-031-84300-6_13",
      source: "crossref",
      kind: "paper",
      title: "Is Attention All You Need?",
      creators: "Patrick Mineault",
      url: null,
      isbn: null,
      venue: "From Human Attention to Computational Attention",
      doi: "10.1007/978-3-031-84300-6_13",
      fandom: null,
      wordCount: null,
      year: 2025,
      cover: null,
    })
  })

  it("strips markup from titles and joins authors", () => {
    const [paper] = parseCrossref({
      message: {
        items: [
          {
            DOI: "10.1/x",
            title: ["On <i>Drosophila</i>  wings"],
            author: [
              { given: "Ada", family: "Lovelace" },
              { family: "Hopper" },
              { name: "The Consortium" },
            ],
          },
        ],
      },
    })
    expect(paper.title).toBe("On Drosophila wings")
    expect(paper.creators).toBe("Ada Lovelace, Hopper, The Consortium")
    expect(paper.venue).toBeNull()
    expect(paper.year).toBeNull()
  })

  it("keeps comparisons in a title while stripping tags", () => {
    const [paper] = parseCrossref({
      message: {
        items: [
          { DOI: "10.1/y", title: ["Effects of <i>p</i> < 0.05 and q > 0.9"] },
        ],
      },
    })
    expect(paper.title).toBe("Effects of p < 0.05 and q > 0.9")
  })

  it("strips tags nested to hide another tag", () => {
    const [paper] = parseCrossref({
      message: { items: [{ DOI: "10.1/z", title: ["A <scr<b>ipt>B"] }] },
    })
    expect(paper.title).not.toMatch(/<[a-z]/i)
  })

  it("marks a book record as a book with its ISBN", () => {
    const [book] = parseCrossref({
      message: {
        items: [
          {
            DOI: "10.5040/1",
            type: "book",
            title: ["All You Need Is LSD"],
            ISBN: ["0586038418", "9781350101272"],
          },
          { DOI: "10.5040/2", type: "monograph", title: ["Another"] },
          { DOI: "10.5040/3", type: "book-chapter", title: ["A Chapter"] },
        ],
      },
    })
    expect(book).toMatchObject({
      kind: "book",
      isbn: "9781350101272",
      url: "https://doi.org/10.5040/1",
    })
    const kinds = parseCrossref({
      message: {
        items: [
          { DOI: "10.5040/2", type: "monograph", title: ["Another"] },
          { DOI: "10.5040/3", type: "book-chapter", title: ["A Chapter"] },
        ],
      },
    }).map((item) => item.kind)
    expect(kinds).toEqual(["book", "paper"])
  })

  it("skips items with an empty title", () => {
    expect(
      parseCrossref({ message: { items: [{ DOI: "10.1/x", title: [] }] } })
    ).toEqual([])
  })
})

describe("parseOpenAlex", () => {
  it("reads a paper with a bare DOI", () => {
    const [paper] = parseOpenAlex(openalex)
    expect(paper).toMatchObject({
      source: "openalex",
      kind: "paper",
      title: "Attention Is All You Need",
      doi: "10.48550/arxiv.1706.03762",
      venue: "neural information processing systems",
      year: 2017,
      wordCount: null,
      fandom: null,
    })
    expect(paper.id).toMatch(/^openalex:/)
  })

  it("decodes an escaped DOI address once", () => {
    const [paper] = parseOpenAlex({
      results: [
        {
          id: "https://openalex.org/W2",
          display_name: "Escaped",
          doi: "https://doi.org/10.1002/(sici)1097%3C1%3E",
        },
      ],
    })
    expect(paper.doi).toBe("10.1002/(sici)1097<1>")
  })

  it("keeps a malformed escape as it is", () => {
    const [paper] = parseOpenAlex({
      results: [
        {
          id: "https://openalex.org/W3",
          display_name: "Odd",
          doi: "https://doi.org/10.1/100%",
        },
      ],
    })
    expect(paper.doi).toBe("10.1/100%")
  })

  it("marks an OpenAlex book as a book", () => {
    const [book] = parseOpenAlex({
      results: [
        { id: "https://openalex.org/W4", display_name: "B", type: "book" },
      ],
    })
    expect(book.kind).toBe("book")
  })

  it("links an OpenAlex book by its DOI", () => {
    const [book] = parseOpenAlex({
      results: [
        {
          id: "https://openalex.org/W5",
          display_name: "B",
          type: "book",
          doi: "https://doi.org/10.1/b",
        },
      ],
    })
    expect(book.url).toBe("https://doi.org/10.1/b")
  })

  it("keeps a work without a DOI or venue", () => {
    const [paper] = parseOpenAlex({
      results: [{ id: "https://openalex.org/W1", display_name: "Notes" }],
    })
    expect(paper).toMatchObject({ doi: null, venue: null, creators: "" })
  })
})

describe("catalogSources", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubFetch(respond: (url: URL) => Response | Promise<Response>) {
    const urls: URL[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = new URL(String(input))
        urls.push(url)
        return respond(url)
      })
    )
    return urls
  }

  const signal = () => new AbortController().signal

  it("leaves OpenAlex out without a key", () => {
    expect(catalogSources({})).toHaveLength(2)
    expect(catalogSources({ OPENALEX_API_KEY: "k" })).toHaveLength(3)
  })

  it("asks each catalog at its configured address", async () => {
    const urls = stubFetch(() => Response.json({}))
    const env = {
      OPEN_LIBRARY_URL: "http://127.0.0.1:1/ol",
      CROSSREF_URL: "http://127.0.0.1:1/cr",
      OPENALEX_URL: "http://127.0.0.1:1/oa",
      OPENALEX_API_KEY: "secret",
      LOOKUP_CONTACT: "reading@example.com",
    }
    await Promise.all(
      catalogSources(env).map((source) => source("dune", signal()))
    )
    const [ol, cr, oa] = urls
    expect(ol.pathname).toBe("/ol/search.json")
    expect(ol.searchParams.get("q")).toBe("dune")
    expect(ol.searchParams.get("limit")).toBe("5")
    expect(cr.pathname).toBe("/cr/works")
    expect(cr.searchParams.get("mailto")).toBe("reading@example.com")
    expect(cr.searchParams.get("rows")).toBe("5")
    expect(oa.pathname).toBe("/oa/works")
    expect(oa.searchParams.get("api_key")).toBe("secret")
    expect(oa.searchParams.get("per-page")).toBe("5")
  })

  it("sends no contact when none is set", async () => {
    const urls = stubFetch(() => Response.json({}))
    await catalogSources({})[1]("dune", signal())
    expect(urls[0].searchParams.has("mailto")).toBe(false)
    expect(urls[0].origin).toBe("https://api.crossref.org")
  })

  it("reports a failed source as null", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const [openLibrary] = catalogSources({})
    stubFetch(() => new Response("down", { status: 500 }))
    expect(await openLibrary("dune", signal())).toBeNull()
    stubFetch(() => {
      throw new TypeError("fetch failed")
    })
    expect(await openLibrary("dune", signal())).toBeNull()
    const aborted = new AbortController()
    aborted.abort()
    stubFetch(() => {
      throw new DOMException("aborted", "AbortError")
    })
    expect(await openLibrary("dune", aborted.signal)).toBeNull()
  })

  it("does not log a lookup the reader cancelled", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    logged.mockClear()
    const cancelled = new AbortController()
    cancelled.abort()
    stubFetch(() => {
      throw new DOMException("aborted", "AbortError")
    })
    expect(await catalogSources({})[0]("dune", cancelled.signal)).toBeNull()
    expect(logged).not.toHaveBeenCalled()
  })

  it("returns parsed candidates on success", async () => {
    stubFetch(() => Response.json(openlibrary))
    const books = await catalogSources({})[0]("dispossessed", signal())
    expect(books?.[0].title).toBe("The Dispossessed")
  })
})
