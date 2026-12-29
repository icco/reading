import { z } from "zod"

import type { ApiKeyInput } from "./api-keys"
import { EMAIL_RULE, parseEmailAddress } from "./email-address"
import { isValidName, NAME_RULE } from "./names"
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password"
import type { WorkValues } from "./work-form"

export interface WorkInput {
  title: string
  creators: string
  url: string | null
  isbn: string | null
  venue: string | null
  doi: string | null
  fandom: string | null
  wordCount: number | null
}

export interface ReadingDates {
  startedOn: string | null
  finishedOn: string | null
}

export interface EntryInput extends WorkInput, ReadingDates {
  notes: string
  notesPublic: boolean
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }

const MAX_ID = 2147483647
const MAX_WORD_COUNT = 100_000_000

function emptyToNull(value: string): string | null {
  return value === "" ? null : value
}

function isWebLink(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return (
    (url.protocol === "http:" || url.protocol === "https:") && url.host !== ""
  )
}

function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  if (year < 1900 || year > 2100) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

function wordCountOf(value: string): number | null {
  const digits = value.replace(/[,\s]/g, "")
  if (!/^\d{1,9}$/.test(digits)) return null
  const count = Number(digits)
  return count <= MAX_WORD_COUNT ? count : null
}

function short(label: string) {
  return z
    .string()
    .max(200, `Keep the ${label} under 200 characters.`)
    .transform(emptyToNull)
}

const workSchema = z.object({
  title: z
    .string()
    .min(1, "Give it a title.")
    .max(500, "Keep the title under 500 characters."),
  creators: z.string().max(500, "Keep the author under 500 characters."),
  url: z
    .string()
    .max(2000, "Keep the link under 2000 characters.")
    .refine(
      (value) => value === "" || isWebLink(value),
      "Links must start with http:// or https://."
    )
    .transform(emptyToNull),
  isbn: short("ISBN"),
  venue: short("venue"),
  doi: short("DOI"),
  fandom: short("fandom"),
  wordCount: z
    .string()
    .refine(
      (value) => value === "" || wordCountOf(value) !== null,
      "Word count must be a whole number up to 100,000,000."
    )
    .transform((value) => (value === "" ? null : wordCountOf(value))),
})

const day = z
  .string()
  .refine(
    (value) => value === "" || isDay(value),
    "Dates look like 2026-12-03."
  )
  .transform(emptyToNull)

const datesSchema = z
  .object({ startedOn: day, finishedOn: day })
  .refine(
    (dates) =>
      !dates.startedOn ||
      !dates.finishedOn ||
      dates.startedOn <= dates.finishedOn,
    "The finish date cannot be before the start date."
  )

const notesSchema = z
  .string()
  .max(20000, "Keep your notes under 20000 characters.")

// Postgres cannot hold a NUL, so one in a field is dropped, not stored.
function text(form: FormData, name: string): string {
  const value = form.get(name)
  if (typeof value !== "string") return ""
  return value.replace(/\r\n/g, "\n").replaceAll("\u0000", "").trim()
}

function fields(form: FormData, names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, text(form, name)]))
}

function result<T>(
  parsed: { success: true; data: T } | { success: false; error: z.ZodError }
): Parsed<T> {
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: parsed.error.issues[0].message }
}

export function parseId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null
  const id = Number(value)
  return id <= MAX_ID ? id : null
}

export function parseWork(form: FormData): Parsed<WorkInput> {
  return result(
    workSchema.safeParse(
      fields(form, [
        "title",
        "creators",
        "url",
        "isbn",
        "venue",
        "doi",
        "fandom",
        "wordCount",
      ])
    )
  )
}

export function parseDates(form: FormData): Parsed<ReadingDates> {
  return result(
    datesSchema.safeParse(fields(form, ["startedOn", "finishedOn"]))
  )
}

export function parseEntry(form: FormData): Parsed<EntryInput> {
  const work = parseWork(form)
  if (!work.ok) return work
  const dates = parseDates(form)
  if (!dates.ok) return dates
  const notes = result(notesSchema.safeParse(text(form, "notes")))
  if (!notes.ok) return notes
  return {
    ok: true,
    value: {
      ...work.value,
      ...dates.value,
      notes: notes.value,
      notesPublic: text(form, "notesPublic") === "true",
    },
  }
}

const optionalText = z.string("must be text or null").nullable().optional()

const jsonSchema = z.strictObject({
  title: optionalText,
  creators: optionalText,
  url: optionalText,
  isbn: optionalText,
  venue: optionalText,
  doi: optionalText,
  fandom: optionalText,
  wordCount: z
    .int("must be a whole number or null")
    .min(0, "must be a whole number or null")
    .nullable()
    .optional(),
  startedOn: optionalText,
  finishedOn: optionalText,
  notes: optionalText,
  notesPublic: z.boolean("must be true or false").optional(),
} satisfies Record<keyof EntryInput, z.ZodType>)

// An entry sent as JSON. A field left out keeps its value from `current`, and
// null empties it. The result goes through the same rules as a form.
export function parseEntryJson(
  body: unknown,
  current: WorkValues
): Parsed<EntryInput> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "Send a JSON object." }
  }
  const parsed = jsonSchema.safeParse(body)
  if (!parsed.success) {
    const [issue] = parsed.error.issues
    return {
      ok: false,
      error:
        issue.code === "unrecognized_keys"
          ? `There is no field ${issue.keys[0].slice(0, 50)}.`
          : `${issue.path.join(".")} ${issue.message}.`,
    }
  }
  const form = new FormData()
  for (const [name, value] of Object.entries(current)) form.set(name, value)
  for (const [name, value] of Object.entries(parsed.data)) {
    if (value !== undefined) form.set(name, value === null ? "" : String(value))
  }
  return parseEntry(form)
}

export function parseApiKey(form: FormData): Parsed<ApiKeyInput> {
  const name = text(form, "name")
  if (!name) return { ok: false, error: "Give the key a name." }
  if (name.length > 50) {
    return { ok: false, error: "Keep the name under 50 characters." }
  }
  const access = text(form, "access")
  if (access !== "read" && access !== "write") {
    return { ok: false, error: "Choose what the key can do." }
  }
  return { ok: true, value: { name, canWrite: access === "write" } }
}

// Padding is trimmed and the rest is taken as typed, so an address with a
// space or a control character inside it is refused, not mended.
export function parseEmailField(
  form: FormData,
  field = "email"
): Parsed<string> {
  const address = parseEmailAddress(form.get(field))
  return address === null
    ? { ok: false, error: EMAIL_RULE }
    : { ok: true, value: address }
}

// A password being chosen, at sign-up or with a reset link. It is taken as
// typed, and typed twice.
export function parseNewPassword(form: FormData): Parsed<string> {
  const password = form.get("password")
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    }
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Use at most ${MAX_PASSWORD_LENGTH} characters.`,
    }
  }
  if (form.get("repeat") !== password) {
    return { ok: false, error: "The two passwords do not match." }
  }
  return { ok: true, value: password }
}

// The cheap checks on a sign-up.
export function parseSignUp(
  form: FormData
): Parsed<{ name: string; password: string }> {
  const name = text(form, "name")
  if (!isValidName(name)) return { ok: false, error: NAME_RULE }
  const password = parseNewPassword(form)
  if (!password.ok) return password
  return { ok: true, value: { name, password: password.value } }
}

const HERE = "http://reading.invalid"

// Where to go after signing in: only paths on this site. Browsers drop tabs
// and newlines and read a backslash as a slash, so "/\t/host" means "//host".
// Resolving ".." can leave "//host" as well, so the resolved path is checked.
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/"
  if (/[\s\\\u0000-\u001f\u007f]/.test(value)) return "/"
  if (!URL.canParse(value, HERE)) return "/"
  const url = new URL(value, HERE)
  if (url.origin !== HERE || url.pathname.startsWith("//")) return "/"
  return url.pathname + url.search + url.hash
}
