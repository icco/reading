import type { Kind } from "../kinds"

export type Env = Record<string, string | undefined>

export type SourceName = "openlibrary" | "crossref" | "openalex" | "web"

export interface Candidate {
  id: string
  source: SourceName
  kind: Kind
  title: string
  creators: string
  url: string | null
  isbn: string | null
  venue: string | null
  doi: string | null
  fandom: string | null
  wordCount: number | null
  year: number | null
  cover: string | null
}

// null means the source failed; [] means it found nothing.
export type Source = (
  query: string,
  signal: AbortSignal
) => Promise<Candidate[] | null>

export function candidate(
  fields: Pick<Candidate, "id" | "source" | "kind" | "title"> &
    Partial<Candidate>
): Candidate {
  return {
    creators: "",
    url: null,
    isbn: null,
    venue: null,
    doi: null,
    fandom: null,
    wordCount: null,
    year: null,
    cover: null,
    ...fields,
  }
}
