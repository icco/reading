import { describe, expect, it } from "vitest"

import { EMAIL_RULE } from "./email-address"
import { NAME_RULE } from "./names"
import {
  parseApiKey,
  parseDates,
  parseEmailField,
  parseEntry,
  parseEntryJson,
  parseId,
  parseNewPassword,
  parseSignUp,
  parseWork,
  safeNext,
} from "./validation"
import { emptyWork, valuesOfEntry } from "./work-form"

function form(fields: Record<string, string>): FormData {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

const book = { title: "The Dispossessed" }

function work(fields: Record<string, string>) {
  return parseWork(form({ ...book, ...fields }))
}

describe("parseId", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["2147483647", 2147483647],
  ])("reads %j", (text, id) => {
    expect(parseId(text)).toBe(id)
  })

  it.each([
    "abc",
    "0",
    "1.5",
    "-1",
    "01",
    " 1",
    "2147483648",
    "99999999999",
    "",
    undefined,
  ])("rejects %j", (text) => {
    expect(parseId(text)).toBeNull()
  })
})

describe("parseWork", () => {
  it("trims text and turns empty fields into null", () => {
    expect(
      work({ title: "  The Dispossessed ", creators: " Ursula K. Le Guin " })
    ).toEqual({
      ok: true,
      value: {
        title: "The Dispossessed",
        creators: "Ursula K. Le Guin",
        url: null,
        isbn: null,
        venue: null,
        doi: null,
        fandom: null,
        wordCount: null,
      },
    })
  })

  it("keeps every detail together", () => {
    expect(
      work({
        isbn: "9780061054884",
        venue: "NeurIPS",
        doi: "10.5555/3295222",
        fandom: "Earthsea",
        wordCount: "12000",
      })
    ).toMatchObject({
      value: {
        isbn: "9780061054884",
        venue: "NeurIPS",
        doi: "10.5555/3295222",
        fandom: "Earthsea",
        wordCount: 12000,
      },
    })
  })

  it("needs a title", () => {
    expect(work({ title: "   " })).toEqual({
      ok: false,
      error: "Give it a title.",
    })
    expect(parseWork(form({}))).toMatchObject({ ok: false })
  })

  it("limits the title to 500 characters", () => {
    expect(work({ title: "a".repeat(500) }).ok).toBe(true)
    expect(work({ title: "a".repeat(501) })).toEqual({
      ok: false,
      error: "Keep the title under 500 characters.",
    })
  })

  it("limits the author to 500 characters", () => {
    expect(work({ creators: "a".repeat(500) }).ok).toBe(true)
    expect(work({ creators: "a".repeat(501) })).toMatchObject({ ok: false })
  })

  it("limits the short fields to 200 characters", () => {
    expect(work({ isbn: "1".repeat(200) }).ok).toBe(true)
    expect(work({ isbn: "1".repeat(201) })).toMatchObject({ ok: false })
    expect(work({ venue: "v".repeat(201) }).ok).toBe(false)
    expect(work({ doi: "d".repeat(201) }).ok).toBe(false)
    expect(work({ fandom: "f".repeat(201) }).ok).toBe(false)
  })

  it.each(["https://example.com/a?b=c#d", "http://example.com"])(
    "accepts the link %s",
    (url) => {
      expect(work({ url })).toMatchObject({ ok: true, value: { url } })
    }
  )

  it.each([
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "ftp://example.com",
    "data:text/html,hi",
    "example.com",
    "//example.com",
    "https://",
  ])("rejects the link %s", (url) => {
    expect(work({ url })).toEqual({
      ok: false,
      error: "Links must start with http:// or https://.",
    })
  })

  it("limits the link to 2000 characters", () => {
    const base = "https://example.com/"
    expect(work({ url: base + "a".repeat(2000 - base.length) }).ok).toBe(true)
    expect(work({ url: base + "a".repeat(2001 - base.length) }).ok).toBe(false)
  })

  it.each([
    ["0", 0],
    ["12000", 12000],
    ["12,000", 12000],
    ["100000000", 100000000],
  ])("reads the word count %j", (wordCount, expected) => {
    expect(work({ wordCount })).toMatchObject({
      value: { wordCount: expected },
    })
  })

  it.each(["100000001", "-1", "1.5", "lots", "1e3"])(
    "rejects the word count %j",
    (wordCount) => {
      expect(work({ wordCount })).toEqual({
        ok: false,
        error: "Word count must be a whole number up to 100,000,000.",
      })
    }
  )
})

describe("a character the database cannot hold", () => {
  it("is dropped from what was typed", () => {
    expect(work({ title: "The\u0000 Dispossessed" })).toMatchObject({
      ok: true,
      value: { title: "The Dispossessed" },
    })
    expect(
      parseEntry(form({ ...book, notes: "Anarres\u0000 is cold." }))
    ).toMatchObject({
      ok: true,
      value: { notes: "Anarres is cold." },
    })
    expect(work({ title: "\u0000" })).toEqual({
      ok: false,
      error: "Give it a title.",
    })
  })
})

describe("parseDates", () => {
  it("reads both dates", () => {
    expect(
      parseDates(form({ startedOn: "2026-11-20", finishedOn: "2026-12-03" }))
    ).toEqual({
      ok: true,
      value: { startedOn: "2026-11-20", finishedOn: "2026-12-03" },
    })
  })

  it("treats missing and empty dates as not set", () => {
    const empty = { ok: true, value: { startedOn: null, finishedOn: null } }
    expect(parseDates(form({}))).toEqual(empty)
    expect(parseDates(form({ startedOn: "", finishedOn: " " }))).toEqual(empty)
  })

  it("accepts a leap day and the same day twice", () => {
    expect(
      parseDates(form({ startedOn: "2024-02-29", finishedOn: "2024-02-29" })).ok
    ).toBe(true)
  })

  it.each([
    "2026-02-30",
    "2025-02-29",
    "2026-13-01",
    "2026-00-10",
    "12/03/2026",
    "2026-1-2",
    "yesterday",
    "1899-12-31",
    "2101-01-01",
  ])("rejects the date %s", (finishedOn) => {
    expect(parseDates(form({ finishedOn }))).toEqual({
      ok: false,
      error: "Dates look like 2026-12-03.",
    })
    expect(parseDates(form({ startedOn: finishedOn })).ok).toBe(false)
  })

  it("rejects a finish before the start", () => {
    expect(
      parseDates(form({ startedOn: "2026-12-03", finishedOn: "2026-12-02" }))
    ).toEqual({
      ok: false,
      error: "The finish date cannot be before the start date.",
    })
  })
})

describe("parseEntry", () => {
  it("reads the details, the dates and the notes together", () => {
    expect(
      parseEntry(
        form({
          ...book,
          fandom: "Earthsea",
          finishedOn: "2026-12-03",
          notes: "  Anarres is cold.\n",
        })
      )
    ).toEqual({
      ok: true,
      value: {
        title: "The Dispossessed",
        creators: "",
        url: null,
        isbn: null,
        venue: null,
        doi: null,
        fandom: "Earthsea",
        wordCount: null,
        startedOn: null,
        finishedOn: "2026-12-03",
        notes: "Anarres is cold.",
        notesPublic: false,
      },
    })
  })

  it("makes notes public only when the box is ticked", () => {
    expect(parseEntry(form({ ...book, notesPublic: "true" }))).toMatchObject({
      value: { notesPublic: true },
    })
    for (const notesPublic of ["", "false", "on"]) {
      expect(parseEntry(form({ ...book, notesPublic }))).toMatchObject({
        value: { notesPublic: false },
      })
    }
  })

  it("needs nothing but a title", () => {
    expect(parseEntry(form(book))).toMatchObject({
      ok: true,
      value: { notes: "", startedOn: null, finishedOn: null },
    })
    expect(parseEntry(form({ notes: "Anarres" }))).toEqual({
      ok: false,
      error: "Give it a title.",
    })
  })

  it("refuses dates in the wrong order", () => {
    expect(
      parseEntry(
        form({ ...book, startedOn: "2026-12-03", finishedOn: "2026-12-02" })
      )
    ).toEqual({
      ok: false,
      error: "The finish date cannot be before the start date.",
    })
  })

  it("allows notes up to the limit", () => {
    expect(parseEntry(form({ ...book, notes: "a".repeat(20000) })).ok).toBe(
      true
    )
    expect(parseEntry(form({ ...book, notes: "a".repeat(20001) }))).toEqual({
      ok: false,
      error: "Keep your notes under 20000 characters.",
    })
  })
})

describe("parseEmailField", () => {
  it("takes an address without its padding", () => {
    expect(parseEmailField(form({ email: " ada@example.com " }))).toEqual({
      ok: true,
      value: "ada@example.com",
    })
    expect(
      parseEmailField(form({ address: "ada@example.com" }), "address")
    ).toEqual({ ok: true, value: "ada@example.com" })
  })

  it("refuses what is not an address", () => {
    const refused = { ok: false, error: EMAIL_RULE }
    expect(parseEmailField(form({ email: "ada" }))).toEqual(refused)
    expect(parseEmailField(form({}))).toEqual(refused)
    expect(
      parseEmailField(form({ email: "ada@example.com\nBcc: eve@example.com" }))
    ).toEqual(refused)
  })
})

describe("a new password", () => {
  const password = "correct horse"

  function typed(fields: Record<string, string>) {
    return parseNewPassword(form({ password, repeat: password, ...fields }))
  }

  it("is taken as typed when it is typed twice", () => {
    expect(typed({})).toEqual({ ok: true, value: password })
    const padded = "  correct horse  "
    expect(typed({ password: padded, repeat: padded })).toEqual({
      ok: true,
      value: padded,
    })
  })

  it("is at least 12 characters", () => {
    expect(password).toHaveLength(13)
    expect(typed({ password: "twelve chars", repeat: "twelve chars" })).toEqual(
      { ok: true, value: "twelve chars" }
    )
    expect(typed({ password: "elevenchars", repeat: "elevenchars" })).toEqual({
      ok: false,
      error: "Use at least 12 characters.",
    })
  })

  it("is at most 1000 characters", () => {
    const longest = "a".repeat(1000)
    expect(typed({ password: longest, repeat: longest })).toEqual({
      ok: true,
      value: longest,
    })
    const longer = "a".repeat(1001)
    expect(typed({ password: longer, repeat: longer })).toEqual({
      ok: false,
      error: "Use at most 1000 characters.",
    })
  })

  it("must be typed the same twice", () => {
    expect(typed({ repeat: `${password}x` })).toEqual({
      ok: false,
      error: "The two passwords do not match.",
    })
  })

  it("is refused when a field is missing", () => {
    expect(parseNewPassword(form({ repeat: password }))).toEqual({
      ok: false,
      error: "Use at least 12 characters.",
    })
    expect(parseNewPassword(form({ password }))).toEqual({
      ok: false,
      error: "The two passwords do not match.",
    })
  })
})

describe("parseSignUp", () => {
  const password = "correct horse battery"

  function signUp(fields: Record<string, string>) {
    return parseSignUp(
      form({ name: "Ada", password, repeat: password, ...fields })
    )
  }

  it("reads a name and a password typed twice", () => {
    expect(signUp({})).toEqual({
      ok: true,
      value: { name: "Ada", password },
    })
  })

  it("trims the name and leaves the password as typed", () => {
    const padded = "  correct horse  "
    expect(signUp({ name: " Ada ", password: padded, repeat: padded })).toEqual(
      { ok: true, value: { name: "Ada", password: padded } }
    )
  })

  it.each(["", "a", "A".repeat(31), "Ada Lovelace", "ada.l", "ada/l", ".."])(
    "refuses the name %j",
    (name) => {
      expect(signUp({ name })).toEqual({ ok: false, error: NAME_RULE })
    }
  )

  it("refuses a password under twelve characters", () => {
    expect(signUp({ password: "elevenchars", repeat: "elevenchars" })).toEqual({
      ok: false,
      error: "Use at least 12 characters.",
    })
  })

  it("accepts twelve and a thousand characters", () => {
    for (const length of [12, 1000]) {
      const long = "a".repeat(length)
      expect(signUp({ password: long, repeat: long }).ok).toBe(true)
    }
  })

  it("refuses a password over a thousand characters", () => {
    const long = "a".repeat(1001)
    expect(signUp({ password: long, repeat: long })).toEqual({
      ok: false,
      error: "Use at most 1000 characters.",
    })
  })

  it("refuses two passwords that differ", () => {
    expect(signUp({ repeat: `${password}x` })).toEqual({
      ok: false,
      error: "The two passwords do not match.",
    })
    expect(signUp({ repeat: ` ${password}` }).ok).toBe(false)
  })

  it("refuses a form without the fields", () => {
    expect(parseSignUp(new FormData())).toEqual({
      ok: false,
      error: NAME_RULE,
    })
    const file = new FormData()
    file.set("name", "Ada")
    file.set("password", new Blob(["x"]))
    file.set("repeat", new Blob(["x"]))
    expect(parseSignUp(file).ok).toBe(false)
  })
})

describe("safeNext", () => {
  it("resolves dot segments inside the site", () => {
    expect(safeNext("/a/../works/3")).toBe("/works/3")
    expect(safeNext("/works//3")).toBe("/works//3")
  })

  it.each(["/", "/account", "/works/3?x=1#notes", "/add"])(
    "keeps the local path %s",
    (path) => {
      expect(safeNext(path)).toBe(path)
    }
  )

  it.each([
    "//example.com",
    "https://example.com",
    "/\t/example.com",
    "/\n/example.com",
    "/\r/example.com",
    " //example.com",
    "/\n",
    "/a b",
    "/\u0000",
    "/\u007f",
    "/\\example.com",
    "/a\\b",
    "/a/..//example.com",
    "/.//example.com",
    "/a/%2e%2e//example.com",
    "/a/b/../..//example.com/path?x=1",
    "account",
    "",
    "javascript:alert(1)",
    undefined,
    null,
    7,
  ])("sends %j home", (path) => {
    expect(safeNext(path)).toBe("/")
  })
})

describe("parseEntryJson", () => {
  const stored = {
    title: "The Dispossessed",
    creators: "Ursula K. Le Guin",
    url: null,
    isbn: null,
    venue: null,
    doi: null,
    fandom: null,
    wordCount: 12000,
    startedOn: "2026-12-01",
    finishedOn: null,
    notes: "Anarres",
    notesPublic: true,
  }

  it("fills in what was left out of a new entry", () => {
    expect(
      parseEntryJson({ title: " Kindred ", wordCount: 90000 }, emptyWork())
    ).toEqual({
      ok: true,
      value: {
        title: "Kindred",
        creators: "",
        url: null,
        isbn: null,
        venue: null,
        doi: null,
        fandom: null,
        wordCount: 90000,
        startedOn: null,
        finishedOn: null,
        notes: "",
        notesPublic: false,
      },
    })
  })

  it("changes only what was given, and null empties a field", () => {
    expect(
      parseEntryJson(
        { finishedOn: "2026-12-03", wordCount: null, notesPublic: false },
        valuesOfEntry(stored)
      )
    ).toEqual({
      ok: true,
      value: {
        ...stored,
        finishedOn: "2026-12-03",
        wordCount: null,
        notesPublic: false,
      },
    })
    expect(parseEntryJson({}, valuesOfEntry(stored))).toEqual({
      ok: true,
      value: stored,
    })
  })

  it("follows the rules of the forms", () => {
    const values = valuesOfEntry(stored)
    for (const [body, error] of [
      [{ title: "" }, "Give it a title."],
      [{ title: null }, "Give it a title."],
      [
        { url: "javascript:alert(1)" },
        "Links must start with http:// or https://.",
      ],
      [{ finishedOn: "3 December" }, "Dates look like 2026-12-03."],
      [
        { finishedOn: "2026-11-30" },
        "The finish date cannot be before the start date.",
      ],
    ] as const) {
      expect(parseEntryJson(body, values)).toEqual({ ok: false, error })
    }
  })

  it("names the field when a value has the wrong type or no such field exists", () => {
    for (const [body, field] of [
      [{ title: 7 }, "title"],
      [{ title: "x", wordCount: "many" }, "wordCount"],
      [{ title: "x", wordCount: -1 }, "wordCount"],
      [{ title: "x", wordCount: 1.5 }, "wordCount"],
      [{ title: "x", notesPublic: "true" }, "notesPublic"],
      [{ title: "x", rating: 5 }, "rating"],
    ] as const) {
      const parsed = parseEntryJson(body, emptyWork())
      expect(parsed).toMatchObject({ ok: false })
      if (!parsed.ok) expect(parsed.error).toContain(field)
    }
  })

  it.each([[null], [undefined], [[]], ["title"], [7]])("refuses %j", (body) => {
    expect(parseEntryJson(body, emptyWork())).toEqual({
      ok: false,
      error: "Send a JSON object.",
    })
  })
})

describe("parseApiKey", () => {
  it("reads a name and what the key may do", () => {
    expect(parseApiKey(form({ name: " Phone ", access: "read" }))).toEqual({
      ok: true,
      value: { name: "Phone", canWrite: false },
    })
    expect(parseApiKey(form({ name: "Phone", access: "write" }))).toEqual({
      ok: true,
      value: { name: "Phone", canWrite: true },
    })
  })

  it("needs a short name and a choice", () => {
    expect(parseApiKey(form({ access: "read" }))).toEqual({
      ok: false,
      error: "Give the key a name.",
    })
    expect(parseApiKey(form({ name: "a".repeat(51), access: "read" }))).toEqual(
      { ok: false, error: "Keep the name under 50 characters." }
    )
    for (const access of ["", "admin"]) {
      expect(parseApiKey(form({ name: "Phone", access }))).toEqual({
        ok: false,
        error: "Choose what the key can do.",
      })
    }
  })
})
