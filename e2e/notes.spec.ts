import { expect, type Page, test } from "@playwright/test"

import {
  addWork,
  entries,
  makePublic,
  openEntry,
  resetDatabase,
  signIn,
  signOut,
} from "./helpers"

const TITLE = "The Dispossessed"

function notes(page: Page) {
  return entries(page).getByRole("article")
}

async function addNote(page: Page, body: string) {
  const mine = entries(page)
  await mine.getByText("Add a note", { exact: true }).click()
  await mine.getByLabel("New note").fill(body)
  await mine.getByRole("button", { name: "Save note" }).click()
}

test.describe.configure({ mode: "serial" })
test.beforeAll(async () => {
  await resetDatabase()
  await makePublic("Ada")
})

test("a reader writes a note in Markdown on their own reading", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await addWork(page, {
    title: TITLE,
    author: "Ursula K. Le Guin",
    finished: "2026-03-05",
  })
  await openEntry(page, TITLE)
  await addNote(page, "**Anarres** is cold.\n\n- dust\n- walls")
  const note = notes(page)
  await expect(note).toHaveCount(1)
  await expect(note.locator("strong")).toHaveText("Anarres")
  await expect(note.locator("li")).toHaveText(["dust", "walls"])
  await expect(note.locator(".prose")).not.toContainText("**")
  await expect(entries(page).getByLabel("New note")).toHaveValue("")
})

test("another reader sees a public work without its notes", async ({
  page,
}) => {
  await signIn(page, "Grace")
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await expect(entries(page)).toContainText(["Finished Mar 5, 2026"])
  const main = page.getByRole("main")
  await expect(main.getByRole("article")).toHaveCount(0)
  await expect(main).not.toContainText("Anarres")
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
  await expect(main.getByText("Add a note", { exact: true })).toHaveCount(0)
  for (const path of ["/readers/ada", "/readers/ADA"]) {
    const response = await page.request.get(path)
    expect(response.status()).toBe(200)
    expect(await response.text()).not.toContain("Anarres")
  }
})

test("a visitor sees the readings but none of the notes", async ({
  page,
  request,
}) => {
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await expect(entries(page)).toContainText(["Finished Mar 5, 2026"])
  const main = page.getByRole("main")
  await expect(main.getByRole("article")).toHaveCount(0)
  await expect(main).not.toContainText("Anarres")
  for (const path of ["/", "/readers/ada"]) {
    const html = await (await request.get(path)).text()
    expect(html).not.toContain("Anarres")
  }
})

test("a session that has ended sees no notes", async ({ page, context }) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await expect(notes(page)).toHaveCount(1)
  const cookies = await context.cookies()
  await signOut(page)
  await context.addCookies(cookies)
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await expect(page.getByRole("main").getByRole("article")).toHaveCount(0)
  await expect(page.getByRole("main")).not.toContainText("Anarres")
})

test("markup in a note is shown as text and runs nothing", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await addNote(
    page,
    '<script>window.pwned = 1</script>\n\n<img src="x" onerror="window.pwned = 1">\n\n[a link](javascript:window.pwned=1) and [safe](https://example.com/)'
  )
  const note = notes(page).nth(1)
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
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await addNote(page, "   ")
  await expect(
    page.getByRole("main").getByRole("alert").filter({ hasText: /./ })
  ).toHaveText("Write something first.")
  await expect(notes(page)).toHaveCount(2)
})

test("a reader edits and deletes their own note", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  const note = notes(page).first()
  await note.getByText("Edit note", { exact: true }).click()
  await expect(note.getByLabel("Your note")).toHaveValue(
    "**Anarres** is cold.\n\n- dust\n- walls"
  )
  await note.getByLabel("Your note").fill("Anarres is *dry*.")
  await note.getByRole("button", { name: "Save changes" }).click()
  await expect(notes(page).first().locator("em")).toHaveText("dry")
  await expect(notes(page).first()).not.toContainText("cold")
  await expect(notes(page)).toHaveCount(2)

  await notes(page).first().getByRole("button", { name: "Delete note" }).click()
  await expect(notes(page)).toHaveCount(1)
  await expect(page.getByRole("main")).not.toContainText("Anarres")
})
