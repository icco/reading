import {
  type APIRequestContext,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test"

import {
  makePrivate,
  makePublic,
  passwords,
  resetDatabase,
  signIn,
  withDatabase,
} from "./helpers"

const ENTRIES = "/api/v1/entries"
const NO_KEY = "Send an API key as a bearer token."
const MISSING = "There is no such entry."

const keys = { read: "", write: "", grace: "" }

function keySection(page: Page): Locator {
  return page.getByRole("region", { name: "API keys" })
}

async function createKey(
  page: Page,
  name: string,
  access: "Read only" | "Read and write",
  password: string = passwords.Ada
): Promise<string> {
  await page.goto("/account")
  const section = keySection(page)
  await section.getByLabel("Name").fill(name)
  await section.getByLabel(access).check()
  await section.getByLabel("Account password").fill(password)
  await section.getByRole("button", { name: "Create key" }).click()
  const shown = section.getByLabel("Your new key")
  await expect(shown).toHaveValue(/^reading_[A-Za-z0-9_-]{43}$/)
  return shown.inputValue()
}

function bearer(key: string) {
  return { headers: { Authorization: `Bearer ${key}` } }
}

async function add(
  request: APIRequestContext,
  key: string,
  data: object
): Promise<number> {
  const response = await request.post(ENTRIES, { ...bearer(key), data })
  expect(response.status()).toBe(201)
  return (await response.json()).id
}

test.describe.configure({ mode: "serial" })
test.beforeAll(resetDatabase)

test("a reader with no keys makes one, which is shown once", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await page.goto("/account")
  const section = keySection(page)
  await expect(section).toContainText("You have no API keys.")
  await expect(section.getByRole("link", { name: "API" })).toHaveAttribute(
    "href",
    "https://github.com/icco/reading/blob/main/docs/api.md"
  )

  keys.read = await createKey(page, "Reader app", "Read only")
  const row = section.getByRole("listitem").filter({ hasText: "Reader app" })
  await expect(row).toContainText("Read only")
  await expect(row).toContainText("Never used")

  await page.reload()
  await expect(row).toBeVisible()
  expect(await page.content()).not.toContain(keys.read)
  keys.write = await createKey(page, "Importer", "Read and write")
  await expect(section.getByRole("listitem")).toHaveCount(2)
})

test("a new key is read-only unless its reader says otherwise", async ({
  page,
}) => {
  await signIn(page, "Grace")
  await page.goto("/account")
  const section = keySection(page)
  // Read only is the choice until another is made.
  await expect(section.getByLabel("Read only")).toBeChecked()
  // A refused form keeps the name and the choice, and makes no key.
  const alert = section.getByRole("alert")
  await section.getByLabel("Name").fill("   ")
  await section.getByLabel("Read and write").check()
  await section.getByLabel("Account password").fill(passwords.Grace)
  await section.getByRole("button", { name: "Create key" }).click()
  await expect(alert).toHaveText("Give the key a name.")
  await expect(section.getByLabel("Read and write")).toBeChecked()
  await section.getByLabel("Name").fill("Hers")
  await section.getByLabel("Account password").fill("not the password")
  await section.getByRole("button", { name: "Create key" }).click()
  await expect(alert).toHaveText("Your current password is wrong.")
  await expect(section.getByLabel("Name")).toHaveValue("Hers")
  await expect(section.getByLabel("Read and write")).toBeChecked()
  await expect(section).toContainText("You have no API keys.")
  keys.grace = await createKey(page, "Hers", "Read and write", passwords.Grace)
})

test("every call needs a working key, and a session is not one", async ({
  page,
}) => {
  await signIn(page, "Ada")
  const attempts: Record<string, string>[] = [
    {},
    { Authorization: "Bearer nope" },
    { Authorization: `Basic ${keys.read}` },
    { Authorization: `Bearer ${keys.read}x` },
  ]
  for (const headers of attempts) {
    for (const path of [
      ENTRIES,
      `${ENTRIES}/1`,
      "/api/v1/readers/ada/entries",
    ]) {
      const response = await page.request.get(path, { headers })
      expect(response.status(), path).toBe(401)
      expect(await response.json()).toEqual({ error: NO_KEY })
      expect(response.headers()["www-authenticate"]).toBe("Bearer")
      expect(response.headers()["cache-control"]).toBe("private, no-store")
    }
  }
})

test("an entry is added, read, changed and deleted", async ({ request }) => {
  const auth = bearer(keys.write)
  const created = await request.post(ENTRIES, {
    ...auth,
    data: {
      title: "The Dispossessed",
      creators: "Ursula K. Le Guin",
      wordCount: 106000,
      finishedOn: "2026-03-05",
      notes: "Anarres is cold.",
    },
  })
  expect(created.status()).toBe(201)
  const entry = await created.json()
  expect(entry).toEqual({
    id: expect.any(Number),
    title: "The Dispossessed",
    creators: "Ursula K. Le Guin",
    url: null,
    isbn: null,
    venue: null,
    doi: null,
    fandom: null,
    wordCount: 106000,
    startedOn: null,
    finishedOn: "2026-03-05",
    notes: "Anarres is cold.",
    notesPublic: false,
  })
  const path = `${ENTRIES}/${entry.id}`
  expect(created.headers().location).toBe(path)
  expect(await (await request.get(path, auth)).json()).toEqual(entry)
  expect(await (await request.get(ENTRIES, auth)).json()).toEqual({
    entries: [entry],
  })

  const changed = await request.patch(path, {
    ...auth,
    data: { startedOn: "2026-02-01", wordCount: null },
  })
  expect(changed.status()).toBe(200)
  const after = { ...entry, startedOn: "2026-02-01", wordCount: null }
  expect(await changed.json()).toEqual(after)
  expect(await (await request.get(path, auth)).json()).toEqual(after)

  const deleted = await request.delete(path, auth)
  expect(deleted.status()).toBe(204)
  expect((await request.get(path, auth)).status()).toBe(404)
  expect((await request.delete(path, auth)).status()).toBe(404)
})

test("a mistake is explained and changes nothing", async ({ request }) => {
  const auth = bearer(keys.write)
  const id = await add(request, keys.write, { title: "Piranesi" })
  const refused = [
    [{ title: "" }, "Give it a title."],
    [{ title: "x", rating: 5 }, "There is no field rating."],
    [{ title: "x", notesPublic: "yes" }, "notesPublic must be true or false."],
  ] as const
  for (const [data, error] of refused) {
    for (const response of [
      await request.post(ENTRIES, { ...auth, data }),
      await request.patch(`${ENTRIES}/${id}`, { ...auth, data }),
    ]) {
      expect(response.status()).toBe(400)
      expect(await response.json()).toEqual({ error })
    }
  }
  const broken = await request.post(ENTRIES, {
    headers: { ...auth.headers, "Content-Type": "application/json" },
    data: Buffer.from("{not json"),
  })
  expect(broken.status()).toBe(400)
  expect(await broken.json()).toEqual({ error: "Send a JSON object." })
  const huge = await request.post(ENTRIES, {
    ...auth,
    data: { title: "x", notes: "a".repeat(2_000_000) },
  })
  expect(huge.status()).toBe(400)
  expect(await huge.json()).toEqual({ error: "Send a JSON object." })
  const { entries } = await (await request.get(ENTRIES, auth)).json()
  expect(entries).toMatchObject([{ id, title: "Piranesi" }])
  for (const missing of ["abc", "0", "999999999", "99999999999"]) {
    const response = await request.get(`${ENTRIES}/${missing}`, auth)
    expect(response.status(), missing).toBe(404)
    expect(await response.json()).toEqual({ error: MISSING })
  }
})

test("a read-only key reads the same log and changes nothing", async ({
  request,
}) => {
  const auth = bearer(keys.read)
  const before = await (await request.get(ENTRIES, auth)).json()
  const [{ id }] = before.entries
  const data = { title: "defaced" }
  for (const response of [
    await request.post(ENTRIES, { ...auth, data }),
    await request.patch(`${ENTRIES}/${id}`, { ...auth, data }),
    await request.delete(`${ENTRIES}/${id}`, auth),
  ]) {
    expect(response.status()).toBe(403)
    expect(await response.json()).toEqual({ error: "This key is read-only." })
  }
  expect(await (await request.get(ENTRIES, auth)).json()).toEqual(before)
})

test("another reader's entries cannot be read or changed by id", async ({
  request,
}) => {
  const id = await add(request, keys.write, {
    title: "Kindred",
    notes: "Mine alone.",
  })
  const path = `${ENTRIES}/${id}`
  const theirs = bearer(keys.grace)
  for (const response of [
    await request.get(path, theirs),
    await request.patch(path, { ...theirs, data: { title: "defaced" } }),
    await request.delete(path, theirs),
  ]) {
    expect(response.status()).toBe(404)
    expect(await response.json()).toEqual({ error: MISSING })
  }
  const kept = await (await request.get(path, bearer(keys.write))).json()
  expect(kept).toMatchObject({ title: "Kindred", notes: "Mine alone." })
})

test("a public log is read by name with its public notes only, and a private one is missing", async ({
  request,
}) => {
  await add(request, keys.write, {
    title: "Babel",
    notes: "Worth it.",
    notesPublic: true,
  })
  const theirs = bearer(keys.grace)
  const path = "/api/v1/readers/ADA/entries"
  const missing = await request.get("/api/v1/readers/nobody/entries", theirs)
  expect(missing.status()).toBe(404)
  const hidden = await request.get(path, theirs)
  expect(hidden.status()).toBe(404)
  expect(await hidden.text()).toBe(await missing.text())
  // Also for its own reader, who has /entries for that.
  expect((await request.get(path, bearer(keys.write))).status()).toBe(404)

  await makePublic("Ada")
  const response = await request.get(path, theirs)
  expect(response.status()).toBe(200)
  const text = await response.text()
  expect(text).not.toContain("Mine alone.")
  expect(text).not.toContain("ada@example.com")
  const body = JSON.parse(text)
  expect(body.reader).toEqual({ name: "Ada" })
  const babel = body.entries.find(
    (entry: { title: string }) => entry.title === "Babel"
  )
  expect(babel).toMatchObject({ notes: "Worth it.", finishedOn: null })
  expect(babel).not.toHaveProperty("notesPublic")
  await makePrivate("Ada")
})

test("a name with a space is read by its escaped form, decoded once", async ({
  request,
}) => {
  await withDatabase(
    (sql) => sql`
      INSERT INTO readers (name, password_hash, is_public)
      VALUES ('Ada Lovelace', 'unset', true)`
  )
  const at = (name: string) =>
    request.get(`/api/v1/readers/${name}/entries`, bearer(keys.grace))
  expect((await at("ada%20lovelace")).status()).toBe(200)
  for (const name of ["ada%2520lovelace", "ada%00", "%25"]) {
    expect((await at(name)).status(), name).toBe(404)
  }
})

test("a revoked key stops working at once, and the other goes on", async ({
  page,
  request,
}) => {
  await signIn(page, "Ada")
  await page.goto("/account")
  const row = keySection(page)
    .getByRole("listitem")
    .filter({ hasText: "Reader app" })
  await expect(row).toContainText("Last used")
  await row.getByRole("button", { name: "Revoke Reader app" }).click()
  await expect(row).toHaveCount(0)
  expect((await request.get(ENTRIES, bearer(keys.read))).status()).toBe(401)
  expect((await request.get(ENTRIES, bearer(keys.write))).status()).toBe(200)
})

test("a reader over the limit is told to wait", async ({ request }) => {
  await resetDatabase()
  const key = "reading_limit-test-key"
  const { createHash } = await import("node:crypto")
  const hash = createHash("sha256").update(key).digest("hex")
  await withDatabase(
    (sql) => sql`
      INSERT INTO api_keys (reader_id, name, token_hash)
      SELECT id, 'Limit', ${hash} FROM readers WHERE name = 'Ada'`
  )
  const statuses: number[] = []
  for (let batch = 0; batch < 10; batch++) {
    const answers = await Promise.all(
      Array.from({ length: 30 }, () => request.get(ENTRIES, bearer(key)))
    )
    statuses.push(...answers.map((answer) => answer.status()))
  }
  expect(new Set(statuses)).toEqual(new Set([200]))
  const refused = await request.get(ENTRIES, bearer(key))
  expect(refused.status()).toBe(429)
  expect(refused.headers()["retry-after"]).toBe("300")
  expect(await refused.json()).toEqual({
    error: "Too many requests. Try again in a few minutes.",
  })
})
