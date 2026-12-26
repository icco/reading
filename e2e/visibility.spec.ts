import { expect, type Locator, type Page, test } from "@playwright/test"

import {
  addWork,
  entries,
  makePublic,
  openAddForm,
  openEntry,
  resetDatabase,
  signIn,
  signOut,
  withDatabase,
} from "./helpers"

// Ada keeps her log private. Grace's is public.

test.describe.configure({ mode: "serial" })
test.beforeAll(async ({ browser }) => {
  await resetDatabase()
  await makePublic("Grace")
  const page = await browser.newPage()
  await signIn(page, "Ada")
  await addWork(page, {
    title: "Piranesi",
    author: "Susanna Clarke",
    finished: "2026-02-01",
    notes: "The House is vast.",
  })
  await signOut(page)
  await signIn(page, "Grace")
  await openAddForm(page)
  await page.getByLabel("Title").fill("Kindred")
  await page.getByLabel("Author").fill("Octavia E. Butler")
  await page.getByLabel("Link").fill("https://example.com/kindred")
  await page.getByLabel("Finished").fill("2024-03-02")
  await page.getByLabel("Notes").fill("Dana deserved better.")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(entries(page)).toContainText(["Kindred"])
  await page.close()
})

const hidden = [
  "Piranesi",
  "Ada's reading log",
  "The House is vast.",
  "ada@example.com",
]

async function expectHidden(page: Page) {
  const missing = await page.request.get("/readers/nobody")
  expect(missing.status()).toBe(404)
  const title = (await missing.text()).match(/<title>.*?<\/title>/)?.[0]
  expect(title).toBeTruthy()
  for (const path of [
    "/readers/ada",
    "/readers/ADA",
    "/readers/Ada?from=home",
  ]) {
    const response = await page.request.get(path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(404)
    const html = await response.text()
    for (const text of hidden) expect(html, path).not.toContain(text)
    expect(html.match(/<title>.*?<\/title>/)?.[0], path).toBe(title)
  }
}

test("a private log is not there for a visitor", async ({ page }) => {
  await expectHidden(page)
})

test("a private log is not there for another reader", async ({ page }) => {
  await signIn(page, "Grace")
  await expectHidden(page)
})

test("a private log is all there for its reader", async ({ page }) => {
  await signIn(page, "Ada")
  for (const path of ["/readers/ada", "/readers/ADA"]) {
    await page.goto(path)
    await expect(
      page.getByRole("heading", { level: 1, name: "Ada's reading log" })
    ).toBeVisible()
    await expect(page.getByRole("main")).toContainText("Only you can see this.")
    await openEntry(page, "Piranesi")
    await expect(page.getByRole("article")).toContainText("The House is vast.")
    await expect(page.getByLabel("Title")).toHaveValue("Piranesi")
  }
})

test("a public log shows a visitor the readings and nothing to change", async ({
  page,
}) => {
  await page.goto("/readers/grace")
  const main = page.getByRole("main")
  await expect(
    page.getByRole("heading", { level: 1, name: "Grace's reading log" })
  ).toBeVisible()
  await expect(main).not.toContainText("Only you can see this.")
  await openEntry(page, "Kindred")
  await expect(main).toContainText("Finished Mar 2, 2024")
  await expect(main.getByRole("article")).toHaveCount(0)
  await expect(main).not.toContainText("Dana deserved better.")
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
  // Neither her notes nor her address are in what a visitor is sent.
  const html = await (await page.request.get("/readers/grace")).text()
  expect(html).not.toContain("Dana deserved better.")
  expect(html).not.toContain("grace@example.com")
})

test("public pages stay out of search and pass no ranking to their links", async ({
  page,
}) => {
  await page.goto("/readers/grace")
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  await openEntry(page, "Kindred")
  await expect(
    page.getByRole("main").getByRole("link", { name: "example.com" })
  ).toHaveAttribute("rel", "nofollow ugc noopener noreferrer")
  const sitemap = await (await page.request.get("/sitemap.xml")).text()
  expect(sitemap.match(/<loc>[^<]*<\/loc>/g)).toEqual([
    "<loc>https://reading.natwelch.com</loc>",
  ])
})

test("another reader sees a public log without its notes or any way to change it", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await page.goto("/readers/grace")
  await openEntry(page, "Kindred")
  const main = page.getByRole("main")
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
  const html = await (await page.request.get("/readers/grace")).text()
  expect(html).not.toContain("Dana deserved better.")
})

test("a name no reader can have is simply not found", async ({ request }) => {
  const long = "a".repeat(6000)
  for (const path of ["/readers/%00", "/readers/ada%00", `/readers/${long}`]) {
    expect((await request.get(path)).status(), path.slice(0, 30)).toBe(404)
  }
})

function everything() {
  return withDatabase(async (sql) =>
    JSON.stringify({
      entries: await sql`
        SELECT id, reader_id, title, started_on, finished_on, notes
        FROM entries ORDER BY id`,
    })
  )
}

// Points a form's hidden id at another row, as a hand-made request would.
async function aim(form: Locator, field: string, id: number) {
  await form
    .locator(`input[name='${field}']`)
    .evaluate((input: HTMLInputElement, value) => {
      input.value = value
    }, String(id))
}

test("forms aimed at another reader's rows change nothing", async ({
  page,
}) => {
  const [theirs] = await withDatabase(
    (sql) => sql`
      SELECT e.id AS entry
      FROM entries e
      JOIN readers r ON r.id = e.reader_id
      WHERE r.name = 'Grace'`
  )
  const before = await everything()
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await openEntry(page, "Piranesi")
  const formWith = (button: string) =>
    page
      .locator("form")
      .filter({ has: page.getByRole("button", { name: button }) })

  await page.getByText("Edit", { exact: true }).click()
  const details = page
    .locator("form")
    .filter({ has: page.locator("[name=title]") })
  await aim(details, "entryId", theirs.entry)
  await details.getByLabel("Title").fill("defaced")
  await details.getByLabel("Notes").fill("defaced")
  await details.getByRole("button").click()
  await expect(details.getByRole("alert")).toHaveText(
    "That entry no longer exists."
  )

  await page.getByText("Delete", { exact: true }).click()
  const remove = formWith("Delete entry")
  await aim(remove, "entryId", theirs.entry)
  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST"
  )
  await remove.getByRole("button").click()
  await answered

  expect(await everything()).toBe(before)
  await page.goto("/readers/grace")
  await expect(entries(page)).toContainText(["Kindred"])
})

test("a name from before the name rule still has its page", async ({
  page,
}) => {
  await withDatabase(async (sql) => {
    const [reader] = await sql`
      INSERT INTO readers (name, password_hash, is_public)
      VALUES ('Ada Lovelace', 'unset', true) RETURNING id`
    await sql`
      INSERT INTO entries (reader_id, title, finished_on)
      VALUES (${reader.id}, 'Frankenstein', '2026-01-01')`
  })
  const response = await page.goto("/readers/ada%20lovelace")
  expect(response?.status()).toBe(200)
  // The name is decoded once: an escaped escape is a different name.
  const twice = await page.request.get("/readers/ada%2520lovelace")
  expect(twice.status()).toBe(404)
  await expect(
    page.getByRole("heading", { level: 1, name: "Ada Lovelace's reading log" })
  ).toBeVisible()
  await expect(entries(page)).toContainText(["Frankenstein"])
})
