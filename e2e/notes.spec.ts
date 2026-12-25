import { expect, type Page, test } from "@playwright/test"

import { addWork, resetDatabase, signIn } from "./helpers"

let book = ""

function reading(page: Page, reader: string) {
  return page
    .getByRole("region", { name: "Readings" })
    .locator("> ul > li")
    .filter({ has: page.getByText(reader, { exact: true }) })
}

function notes(page: Page, reader: string) {
  return reading(page, reader).getByRole("article")
}

async function addNote(page: Page, reader: string, body: string) {
  const mine = reading(page, reader)
  await mine.getByText("Add a note", { exact: true }).click()
  await mine.getByLabel("New note").fill(body)
  await mine.getByRole("button", { name: "Save note" }).click()
}

test.describe.configure({ mode: "serial" })
test.beforeAll(resetDatabase)

test("a reader writes a note in Markdown on their own reading", async ({
  page,
}) => {
  await signIn(page, "Ada")
  book = await addWork(page, {
    title: "The Dispossessed",
    author: "Ursula K. Le Guin",
    finished: "2026-03-05",
  })
  await addNote(page, "Ada", "**Anarres** is cold.\n\n- dust\n- walls")
  const note = notes(page, "Ada")
  await expect(note).toHaveCount(1)
  await expect(note.locator("strong")).toHaveText("Anarres")
  await expect(note.locator("li")).toHaveText(["dust", "walls"])
  await expect(note.locator(".prose")).not.toContainText("**")
  await expect(reading(page, "Ada").getByLabel("New note")).toHaveValue("")
})

test("the other reader sees the note but cannot change it", async ({
  page,
}) => {
  await signIn(page, "Grace")
  await page.goto(book)
  await expect(notes(page, "Ada")).toContainText("Anarres is cold.")
  const theirs = reading(page, "Ada")
  await expect(theirs.getByText("Edit note", { exact: true })).toHaveCount(0)
  await expect(theirs.getByText("Add a note", { exact: true })).toHaveCount(0)
  await expect(theirs.locator("form, textarea")).toHaveCount(0)

  await page.getByLabel("Finished").fill("2026-06-10")
  await page.getByRole("button", { name: "Log my reading" }).click()
  await addNote(page, "Grace", "Shevek deserved better.")
  await expect(notes(page, "Grace")).toHaveText([/Shevek deserved better\./])
  await expect(notes(page, "Ada")).toHaveCount(1)
  await expect(notes(page, "Ada")).not.toContainText("Shevek")
})

test("a visitor sees the readings but none of the notes", async ({
  page,
  request,
}) => {
  await page.goto(book)
  await expect(reading(page, "Ada")).toContainText("Finished Mar 5, 2026")
  await expect(reading(page, "Grace")).toContainText("Finished Jun 10, 2026")
  const main = page.getByRole("main")
  await expect(main.getByRole("article")).toHaveCount(0)
  await expect(main).not.toContainText("Anarres")
  await expect(main).not.toContainText("Shevek")
  for (const path of [book, "/", `${book}/edit`]) {
    const html = await (await request.get(path)).text()
    expect(html).not.toContain("Anarres")
    expect(html).not.toContain("Shevek")
  }
})

test("a session that has ended sees no notes", async ({ page, context }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  await expect(notes(page, "Ada")).toHaveCount(1)
  const cookies = await context.cookies()
  await page.goto("/account")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible()
  await context.addCookies(cookies)
  await page.goto(book)
  await expect(page.getByRole("main").getByRole("article")).toHaveCount(0)
  await expect(page.getByRole("main")).not.toContainText("Anarres")
})

test("markup in a note is shown as text and runs nothing", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  await addNote(
    page,
    "Ada",
    '<script>window.pwned = 1</script>\n\n<img src="x" onerror="window.pwned = 1">\n\n[a link](javascript:window.pwned=1) and [safe](https://example.com/)'
  )
  const note = notes(page, "Ada").nth(1)
  await expect(note).toContainText("a link")
  await expect(note.locator("script, img")).toHaveCount(0)
  await expect(note.locator("a[href^='javascript']")).toHaveCount(0)
  await expect(note.getByRole("link", { name: "safe" })).toHaveAttribute(
    "href",
    "https://example.com/"
  )
  await page.reload()
  expect(await page.evaluate(() => "pwned" in window)).toBe(false)
})

test("an empty note is refused", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  await addNote(page, "Ada", "   ")
  await expect(
    page.getByRole("main").getByRole("alert").filter({ hasText: /./ })
  ).toHaveText("Write something first.")
  await expect(notes(page, "Ada")).toHaveCount(2)
})

test("a reader edits and deletes their own note", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  const note = notes(page, "Ada").first()
  await note.getByText("Edit note", { exact: true }).click()
  await expect(note.getByLabel("Your note")).toHaveValue(
    "**Anarres** is cold.\n\n- dust\n- walls"
  )
  await note.getByLabel("Your note").fill("Anarres is *dry*.")
  await note.getByRole("button", { name: "Save changes" }).click()
  await expect(notes(page, "Ada").first().locator("em")).toHaveText("dry")
  await expect(notes(page, "Ada").first()).not.toContainText("cold")
  await expect(notes(page, "Ada")).toHaveCount(2)

  await notes(page, "Ada")
    .first()
    .getByRole("button", { name: "Delete note" })
    .click()
  await expect(notes(page, "Ada")).toHaveCount(1)
  await expect(page.getByRole("main")).not.toContainText("Anarres")
  await expect(notes(page, "Grace")).toHaveCount(1)
})
