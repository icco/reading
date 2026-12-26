import { z } from "zod"

import { doiUrl } from "../format"
import { type Candidate, candidate, type Env, type Source } from "./types"

const LIMIT = 5
const TIMEOUT_MS = 3000

const TAG = /<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*)?\/?>/gi

function cleanText(value: string): string {
  let text = value
  for (let previous = ""; previous !== text;) {
    previous = text
    text = text.replace(TAG, "")
  }
  return text.replace(/\s+/g, " ").trim()
}

const CROSSREF_BOOKS = new Set([
  "book",
  "monograph",
  "edited-book",
  "reference-book",
  "book-set",
  "book-series",
])

function bareDoi(address: string): string {
  const doi = address.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
  try {
    return decodeURIComponent(doi)
  } catch {
    return doi
  }
}

function records<T>(schema: z.ZodType<T>, list: unknown): T[] {
  if (!Array.isArray(list)) return []
  return list.flatMap((item) => {
    const parsed = schema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  })
}

const openLibraryDoc = z.object({
  key: z.string(),
  title: z.string().optional(),
  author_name: z.array(z.string()).optional(),
  first_publish_year: z.number().int().optional(),
  isbn: z.array(z.string()).optional(),
  cover_i: z.number().int().optional(),
})

function pickIsbn(isbns: string[] = []): string | null {
  return isbns.find((isbn) => /^97[89]\d{10}$/.test(isbn)) ?? isbns[0] ?? null
}

export function parseOpenLibrary(body: unknown): Candidate[] {
  const docs = z.object({ docs: z.unknown() }).safeParse(body)
  if (!docs.success) return []
  return records(openLibraryDoc, docs.data.docs).flatMap((doc) => {
    const title = cleanText(doc.title ?? "")
    if (!title) return []
    return [
      candidate({
        id: `openlibrary:${doc.key}`,
        source: "openlibrary",
        kind: "book",
        title,
        creators: (doc.author_name ?? []).join(", "),
        url: `https://openlibrary.org${doc.key}`,
        isbn: pickIsbn(doc.isbn),
        year: doc.first_publish_year ?? null,
        cover:
          doc.cover_i === undefined
            ? null
            : `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`,
      }),
    ]
  })
}

const crossrefItem = z.object({
  DOI: z.string(),
  type: z.string().optional(),
  ISBN: z.array(z.string()).optional(),
  title: z.array(z.string()).optional(),
  author: z
    .array(
      z.object({
        given: z.string().optional(),
        family: z.string().optional(),
        name: z.string().optional(),
      })
    )
    .optional(),
  "container-title": z.array(z.string()).optional(),
  issued: z
    .object({ "date-parts": z.array(z.array(z.number().nullable())) })
    .optional(),
})

export function parseCrossref(body: unknown): Candidate[] {
  const message = z
    .object({ message: z.object({ items: z.unknown() }) })
    .safeParse(body)
  if (!message.success) return []
  return records(crossrefItem, message.data.message.items).flatMap((item) => {
    const title = cleanText(item.title?.[0] ?? "")
    if (!title) return []
    const creators = (item.author ?? [])
      .map((author) =>
        cleanText(
          author.name ?? [author.given, author.family].filter(Boolean).join(" ")
        )
      )
      .filter(Boolean)
      .join(", ")
    const venue = cleanText(item["container-title"]?.[0] ?? "")
    const book = CROSSREF_BOOKS.has(item.type ?? "")
    return [
      candidate({
        id: `crossref:${item.DOI}`,
        source: "crossref",
        kind: book ? "book" : "paper",
        isbn: item.ISBN ? pickIsbn(item.ISBN) : null,
        // The book form has no DOI field, so a book keeps its DOI as its link.
        url: book ? doiUrl(item.DOI) : null,
        title,
        creators,
        venue: venue || null,
        doi: item.DOI,
        year: item.issued?.["date-parts"][0]?.[0] ?? null,
      }),
    ]
  })
}

const openAlexWork = z.object({
  id: z.string(),
  type: z.string().nullable().optional(),
  display_name: z.string().nullable().optional(),
  doi: z.string().nullable().optional(),
  publication_year: z.number().int().nullable().optional(),
  authorships: z
    .array(
      z.object({
        author: z.object({ display_name: z.string().nullable().optional() }),
      })
    )
    .optional(),
  primary_location: z
    .object({
      source: z
        .object({ display_name: z.string().nullable().optional() })
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
})

export function parseOpenAlex(body: unknown): Candidate[] {
  const results = z.object({ results: z.unknown() }).safeParse(body)
  if (!results.success) return []
  return records(openAlexWork, results.data.results).flatMap((work) => {
    const title = cleanText(work.display_name ?? "")
    if (!title) return []
    return [
      candidate({
        id: `openalex:${work.id.replace(/^https:\/\/openalex\.org\//, "")}`,
        source: "openalex",
        kind: work.type === "book" ? "book" : "paper",
        url:
          work.type === "book" && work.doi ? doiUrl(bareDoi(work.doi)) : null,
        title,
        creators: (work.authorships ?? [])
          .map((authorship) => authorship.author.display_name ?? "")
          .filter(Boolean)
          .join(", "),
        venue: work.primary_location?.source?.display_name ?? null,
        doi: work.doi ? bareDoi(work.doi) : null,
        year: work.publication_year ?? null,
      }),
    ]
  })
}

function jsonSource(
  name: string,
  address: (query: string) => URL,
  parse: (body: unknown) => Candidate[]
): Source {
  return async (query, signal) => {
    try {
      const response = await fetch(address(query), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        headers: { accept: "application/json" },
      })
      if (!response.ok) throw new Error(`answered ${response.status}`)
      return parse(await response.json())
    } catch (error) {
      if (!signal.aborted) console.error(`Lookup source ${name} failed:`, error)
      return null
    }
  }
}

function endpoint(base: string, path: string): URL {
  return new URL(`${base.replace(/\/$/, "")}${path}`)
}

export function catalogSources(env: Env = process.env): Source[] {
  const sources = [
    jsonSource(
      "openlibrary",
      (query) => {
        const url = endpoint(
          env.OPEN_LIBRARY_URL || "https://openlibrary.org",
          "/search.json"
        )
        url.searchParams.set("q", query)
        url.searchParams.set(
          "fields",
          "key,title,author_name,first_publish_year,isbn,cover_i"
        )
        url.searchParams.set("limit", String(LIMIT))
        return url
      },
      parseOpenLibrary
    ),
    jsonSource(
      "crossref",
      (query) => {
        const url = endpoint(
          env.CROSSREF_URL || "https://api.crossref.org",
          "/works"
        )
        url.searchParams.set("query.bibliographic", query)
        url.searchParams.set("rows", String(LIMIT))
        url.searchParams.set(
          "select",
          "DOI,type,ISBN,title,author,container-title,issued"
        )
        if (env.LOOKUP_CONTACT)
          url.searchParams.set("mailto", env.LOOKUP_CONTACT)
        return url
      },
      parseCrossref
    ),
  ]
  const key = env.OPENALEX_API_KEY
  if (key) {
    sources.push(
      jsonSource(
        "openalex",
        (query) => {
          const url = endpoint(
            env.OPENALEX_URL || "https://api.openalex.org",
            "/works"
          )
          url.searchParams.set("search", query)
          url.searchParams.set("per-page", String(LIMIT))
          url.searchParams.set(
            "select",
            "id,type,doi,display_name,publication_year,authorships,primary_location"
          )
          url.searchParams.set("api_key", key)
          return url
        },
        parseOpenAlex
      )
    )
  }
  return sources
}
