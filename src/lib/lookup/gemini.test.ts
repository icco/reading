import { describe, expect, it, vi } from "vitest"

import { geminiFromEnv, parseFanfic, parseRanking } from "./gemini"

const work = (url: string) => ({
  title: "All the Young Dudes",
  authors: ["MsKingBean89"],
  fandom: "Harry Potter - J. K. Rowling",
  url,
})

describe("parseFanfic", () => {
  it("keeps an AO3 work address", () => {
    expect(
      parseFanfic({ works: [work("https://archiveofourown.org/works/123")] })
    ).toEqual([
      {
        id: "web:123",
        source: "web",
        kind: "fanfic",
        title: "All the Young Dudes",
        creators: "MsKingBean89",
        url: "https://archiveofourown.org/works/123",
        isbn: null,
        venue: null,
        doi: null,
        fandom: "Harry Potter - J. K. Rowling",
        wordCount: null,
        year: null,
        cover: null,
      },
    ])
  })

  it("trims a chapter, query and hash off the address", () => {
    const [fic] = parseFanfic({
      works: [
        work(
          "http://archiveofourown.org/works/123/chapters/9?view_adult=true#x"
        ),
      ],
    })
    expect(fic.url).toBe("https://archiveofourown.org/works/123")
  })

  it("drops addresses that are not AO3 works", () => {
    const urls = [
      "https://archiveofourown.org/series/5",
      "https://ao3.org/works/1",
      "https://example.com/works/1",
      "https://archiveofourown.org.evil.com/works/1",
      "not a url",
    ]
    expect(parseFanfic({ works: urls.map(work) })).toEqual([])
  })

  it("never takes numbers or identifiers from the model", () => {
    const [fic] = parseFanfic({
      works: [
        {
          ...work("https://archiveofourown.org/works/7"),
          wordCount: 526969,
          isbn: "9780000000000",
          doi: "10.1/x",
        },
      ],
    })
    expect(fic).toMatchObject({ wordCount: null, isbn: null, doi: null })
  })

  it("gives nothing for a body of the wrong shape", () => {
    expect(parseFanfic(null)).toEqual([])
    expect(parseFanfic({ works: "x" })).toEqual([])
  })

  it("keeps one entry per work", () => {
    const fics = parseFanfic({
      works: [
        work("https://archiveofourown.org/works/1"),
        work("https://archiveofourown.org/works/1/chapters/2"),
      ],
    })
    expect(fics).toHaveLength(1)
  })
})

describe("parseRanking", () => {
  it("reads the ranking list", () => {
    expect(
      parseRanking('{"ranking":[{"id":"a","kind":"book"},{"id":"b"}]}')
    ).toEqual([{ id: "a", kind: "book" }, { id: "b" }])
  })

  it("gives nothing for text that is not the expected JSON", () => {
    expect(parseRanking("sorry")).toEqual([])
    expect(parseRanking('{"ranking":"a"}')).toEqual([])
    expect(parseRanking(undefined)).toEqual([])
  })
})

describe("geminiFromEnv", () => {
  it("is null without a key", () => {
    expect(geminiFromEnv({})).toBeNull()
  })

  it("calls the v1beta API at the gateway, which is all LiteLLM serves", async () => {
    const urls: string[] = []
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        urls.push(input instanceof Request ? input.url : String(input))
        return Response.json({
          candidates: [
            { content: { parts: [{ text: '{"ranking":[{"id":"a"}]}' }] } },
          ],
        })
      })
    )
    try {
      const gemini = geminiFromEnv({
        GEMINI_API_KEY: "k",
        GOOGLE_GEMINI_BASE_URL: "http://127.0.0.1:1",
      })
      const ranking = await gemini?.rank(
        "dune",
        [],
        new AbortController().signal
      )
      expect(ranking).toEqual([{ id: "a" }])
      expect(urls[0]).toMatch(
        /^http:\/\/127\.0\.0\.1:1\/v1beta\/models\/[^/]+:generateContent/
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
