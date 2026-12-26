import { expect, type Locator, type Page, test } from "@playwright/test"

import {
  addWork,
  makePublic,
  openAddForm,
  resetDatabase,
  signIn,
  signOut,
  withDatabase,
} from "./helpers"

// Ada keeps her log private. Grace's is public.
let adasWork = ""
let gracesWork = ""

async function addNote(page: Page, body: string) {
  await page.getByText("Add a note", { exact: true }).click()
  await page.getByLabel("New note").fill(body)
  await page.getByRole("button", { name: "Save note" }).click()
  await expect(page.getByRole("article")).toContainText(body)
}

test.describe.configure({ mode: "serial" })
test.beforeAll(async ({ browser }) => {
  await resetDatabase()
  await makePublic("Grace")
  const page = await browser.newPage()
  await signIn(page, "Ada")
  adasWork = await addWork(page, {
    title: "Piranesi",
    author: "Susanna Clarke",
    finished: "2026-02-01",
  })
  await addNote(page, "The House is vast.")
  await signOut(page)
  await signIn(page, "Grace")
  await openAddForm(page)
  await page.getByLabel("Title").fill("Kindred")
  await page.getByLabel("Author").fill("Octavia E. Butler")
  await page.getByLabel("Link").fill("https://example.com/kindred")
  await page.getByLabel("Finished").fill("2024-03-02")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/works\/\d+$/)
  gracesWork = new URL(page.url()).pathname
  await addNote(page, "Dana deserved better.")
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
    "/readers/Ada?kind=book",
    adasWork,
    `${adasWork}/edit`,
  ]) {
    const response = await page.request.get(path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(404)
    const html = await response.text()
    for (const text of hidden) expect(html, path).not.toContain(text)
    expect(html.match(/<title>.*?<\/title>/)?.[0], path).toBe(title)
  }
}

test("a private log and its works are not there for a visitor", async ({
  page,
}) => {
  await expectHidden(page)
})

test("a private log and its works are not there for another reader", async ({
  page,
}) => {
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
    await expect(page.getByRole("link", { name: "Piranesi" })).toHaveAttribute(
      "href",
      adasWork
    )
  }
  await page.goto(adasWork)
  await expect(page.getByRole("article")).toContainText("The House is vast.")
  await page.getByRole("link", { name: "Edit details" }).click()
  await expect(page.getByLabel("Title")).toHaveValue("Piranesi")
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
  await main.getByRole("link", { name: "Kindred" }).click()
  await expect(page).toHaveURL(new RegExp(`${gracesWork}$`))
  await expect(main).toContainText("Finished Mar 2, 2024")
  await expect(main.getByRole("article")).toHaveCount(0)
  await expect(main).not.toContainText("Dana deserved better.")
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
  await expect(main.getByRole("link", { name: "Edit details" })).toHaveCount(0)
  // Neither her notes nor her address are in what a visitor is sent.
  for (const path of [gracesWork, "/readers/grace"]) {
    const html = await (await page.request.get(path)).text()
    expect(html, path).not.toContain("Dana deserved better.")
    expect(html, path).not.toContain("grace@example.com")
  }
})

test("public pages stay out of search and pass no ranking to their links", async ({
  page,
}) => {
  for (const path of ["/readers/grace", gracesWork]) {
    await page.goto(path)
    await expect(page.locator("meta[name='robots']")).toHaveAttribute(
      "content",
      "noindex"
    )
  }
  await expect(
    page.getByRole("main").getByRole("link", { name: "example.com" })
  ).toHaveAttribute("rel", "nofollow ugc noopener noreferrer")
  const sitemap = await (await page.request.get("/sitemap.xml")).text()
  expect(sitemap.match(/<loc>[^<]*<\/loc>/g)).toEqual([
    "<loc>https://reading.natwelch.com</loc>",
  ])
})

test("a reader cannot open the edit page of another reader's work", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await page.goto(gracesWork)
  await expect(
    page.getByRole("heading", { level: 1, name: "Kindred" })
  ).toBeVisible()
  const response = await page.goto(`${gracesWork}/edit`)
  expect(response?.status()).toBe(404)
  await expect(page.getByLabel("Title")).toHaveCount(0)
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
      works: await sql`SELECT id, reader_id, title FROM works ORDER BY id`,
      readings: await sql`
        SELECT id, work_id, reader_id, started_on, finished_on
        FROM readings ORDER BY id`,
      notes: await sql`SELECT id, reading_id, body FROM notes ORDER BY id`,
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
      SELECT g.work_id AS work, g.id AS reading, n.id AS note
      FROM readings g
      JOIN readers r ON r.id = g.reader_id
      JOIN notes n ON n.reading_id = g.id
      WHERE r.name = 'Grace'`
  )
  const before = await everything()
  await signIn(page, "Ada")
  await page.goto(adasWork)
  const formWith = (button: string) =>
    page
      .locator("form")
      .filter({ has: page.getByRole("button", { name: button }) })

  const log = formWith("Log my reading")
  await aim(log, "workId", theirs.work)
  await log.getByRole("button").click()
  await expect(log.getByRole("alert")).toHaveText(
    "That entry no longer exists."
  )

  await page.getByText("Add a note", { exact: true }).click()
  const add = formWith("Save note")
  await aim(add, "readingId", theirs.reading)
  await add.getByLabel("New note").fill("mine now")
  await add.getByRole("button").click()
  await expect(add.getByRole("alert")).toHaveText(
    "That reading is not yours to add to."
  )

  await page.getByText("Edit dates", { exact: true }).click()
  const dates = formWith("Save dates")
  await aim(dates, "readingId", theirs.reading)
  await dates.getByLabel("Finished").fill("2020-01-01")
  await dates.getByRole("button").click()
  await expect(dates.getByRole("alert")).toHaveText(
    "That reading is not yours to change."
  )

  await page.getByText("Edit note", { exact: true }).click()
  const edit = formWith("Save changes")
  await aim(edit, "noteId", theirs.note)
  await edit.getByLabel("Your note").fill("defaced")
  await edit.getByRole("button").click()
  await expect(edit.getByRole("alert")).toHaveText(
    "That note is not yours to change."
  )

  const drop = formWith("Delete note")
  await aim(drop, "noteId", theirs.note)
  await drop.getByRole("button").click()
  await expect(page.getByRole("article")).toContainText("The House is vast.")

  await page.getByText("Delete", { exact: true }).click()
  const remove = formWith("Delete reading")
  await aim(remove, "readingId", theirs.reading)
  await remove.getByRole("button").click()
  await expect(page).toHaveURL(/\/readers\/ada$/)

  expect(await everything()).toBe(before)
  await page.goto(gracesWork)
  await expect(page.getByRole("main")).toContainText("Finished Mar 2, 2024")
})

test("a name from before the name rule still has its page", async ({
  page,
}) => {
  await withDatabase(async (sql) => {
    const [reader] = await sql`
      INSERT INTO readers (name, password_hash, is_public)
      VALUES ('Ada Lovelace', 'unset', true) RETURNING id`
    const [work] = await sql`
      INSERT INTO works (reader_id, kind, title)
      VALUES (${reader.id}, 'book', 'Frankenstein') RETURNING id`
    await sql`
      INSERT INTO readings (work_id, reader_id, finished_on)
      VALUES (${work.id}, ${reader.id}, '2026-01-01')`
  })
  const response = await page.goto("/readers/ada%20lovelace")
  expect(response?.status()).toBe(200)
  // The name is decoded once: an escaped escape is a different name.
  const twice = await page.request.get("/readers/ada%2520lovelace")
  expect(twice.status()).toBe(404)
  await expect(
    page.getByRole("heading", { level: 1, name: "Ada Lovelace's reading log" })
  ).toBeVisible()
  await page.getByRole("link", { name: "Frankenstein" }).click()
  await page
    .getByRole("main")
    .getByRole("link", { name: "Ada Lovelace's reading log" })
    .click()
  await expect(page).toHaveURL(/\/readers\/ada%20lovelace$/)
  await expect(page.getByRole("link", { name: "Frankenstein" })).toBeVisible()
})
