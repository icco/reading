import type { OwnEntry } from "./entries"
import type { Candidate } from "./lookup/types"

export const WORK_FIELDS = [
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
  "notes",
  "notesPublic",
] as const

export type WorkValues = Record<(typeof WORK_FIELDS)[number], string>

export interface WorkFormState {
  error?: string
  message?: string
  values?: WorkValues
}

export type WorkFormAction = (
  state: WorkFormState,
  form: FormData
) => Promise<WorkFormState>

export function emptyWork(): WorkValues {
  return {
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

export function valuesOfEntry(work: Omit<OwnEntry, "id">): WorkValues {
  return {
    title: work.title,
    creators: work.creators,
    url: work.url ?? "",
    isbn: work.isbn ?? "",
    venue: work.venue ?? "",
    doi: work.doi ?? "",
    fandom: work.fandom ?? "",
    wordCount: work.wordCount === null ? "" : String(work.wordCount),
    startedOn: work.startedOn ?? "",
    finishedOn: work.finishedOn ?? "",
    notes: work.notes,
    notesPublic: work.notesPublic ? "true" : "",
  }
}

export function valuesOfCandidate(
  candidate: Candidate,
  finishedOn: string
): WorkValues {
  return {
    ...emptyWork(),
    title: candidate.title.slice(0, 500),
    creators: candidate.creators.slice(0, 500),
    url: candidate.url ?? "",
    isbn: candidate.isbn ?? "",
    venue: (candidate.venue ?? "").slice(0, 200),
    doi: candidate.doi ?? "",
    finishedOn,
  }
}
