import type { Candidate } from "./lookup/types"
import type { WorkInput } from "./validation"

export const WORK_FIELDS = [
  "kind",
  "title",
  "creators",
  "url",
  "isbn",
  "venue",
  "doi",
  "fandom",
  "wordCount",
  "startedOn",
  "finishedOn",
] as const

export type WorkValues = Record<(typeof WORK_FIELDS)[number], string>

export interface WorkFormState {
  error?: string
  values?: WorkValues
}

export type WorkFormAction = (
  state: WorkFormState,
  form: FormData
) => Promise<WorkFormState>

export function emptyWork(): WorkValues {
  return {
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
  }
}

export function workValues(form: FormData): WorkValues {
  const values = emptyWork()
  for (const field of WORK_FIELDS) {
    const value = form.get(field)
    if (typeof value === "string") values[field] = value
  }
  return values
}

export function valuesOfWork(work: WorkInput): WorkValues {
  return {
    ...emptyWork(),
    kind: work.kind,
    title: work.title,
    creators: work.creators,
    url: work.url ?? "",
    isbn: work.isbn ?? "",
    venue: work.venue ?? "",
    doi: work.doi ?? "",
    fandom: work.fandom ?? "",
    wordCount: work.wordCount === null ? "" : String(work.wordCount),
  }
}

export function valuesOfCandidate(
  candidate: Candidate,
  finishedOn: string
): WorkValues {
  return {
    kind: candidate.kind,
    title: candidate.title.slice(0, 500),
    creators: candidate.creators.slice(0, 500),
    url: candidate.url ?? "",
    isbn: candidate.isbn ?? "",
    venue: (candidate.venue ?? "").slice(0, 200),
    doi: candidate.doi ?? "",
    fandom: (candidate.fandom ?? "").slice(0, 200),
    wordCount: candidate.wordCount === null ? "" : String(candidate.wordCount),
    startedOn: "",
    finishedOn,
  }
}
