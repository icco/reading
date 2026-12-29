import { expect, type Page, test } from "@playwright/test"

import {
  addWork,
  entries,
  makePrivate,
  makePublic,
  openEntry,
  resetDatabase,
  signIn,
  signOut,
} from "./helpers"

const TITLE = "The Dispossessed"
const FIRST = "**Anarres** is cold.\n\n- dust\n- walls"

function notes(page: Page) {
  return entries(page).getByRole("article")
}

const SHOW = "Show this note on my public log"

async function setShown(page: Page, shown: boolean) {
  const entry = await openEntry(page, TITLE)
  await entry.getByLabel(SHOW).setChecked(shown)
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(entry.getByText("Saved.")).toBeVisible()
  await expect(entry.getByLabel(SHOW)).toBeChecked({ checked: shown })
}

async function saveNotes(page: Page, body: string) {
  const entry = await openEntry(page, TITLE)
  await entry.getByLabel("Notes").fill(body)
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(entry.getByText("Saved.")).toBeVisible()
}

test.describe.configure({ mode: "serial" })
test.beforeAll(async () => {
  await resetDatabase()
  await makePublic("Ada")
})

test("a reader writes notes in Markdown when adding an entry", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await addWork(page, {
    title: TITLE,
    author: "Ursula K. Le Guin",
    finished: "2026-03-05",
    notes: FIRST,
  })
  await openEntry(page, TITLE)
  const note = notes(page)
  await expect(note).toHaveCount(1)
  await expect(note.locator("strong")).toHaveText("Anarres")
  await expect(note.locator("li")).toHaveText(["dust", "walls"])
  await expect(note.locator(".prose")).not.toContainText("**")
  await expect(entries(page).getByLabel("Notes")).toBeVisible()
  await expect(entries(page).getByLabel("Notes")).toHaveValue(FIRST)
  await expect(entries(page).getByLabel(SHOW)).not.toBeChecked()
  await expect(entries(page).getByLabel("Title")).toBeHidden()
})

test("another reader sees a public log without its notes", async ({ page }) => {
  await signIn(page, "Grace")
  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await expect(entries(page)).toContainText(["Finished Mar 5, 2026"])
  const main = page.getByRole("main")
  await expect(main.getByRole("article")).toHaveCount(0)
  await expect(main).not.toContainText("Anarres")
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
  for (const path of ["/readers/ada", "/readers/ADA"]) {
    const response = await page.request.get(path)
    expect(response.status()).toBe(200)
    expect(await response.text()).not.toContain("Anarres")
  }
})

test("a visitor sees the entries but none of the notes", async ({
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
  const html = await (await page.request.get("/readers/ada")).text()
  expect(html).not.toContain("Anarres")
})

test("a reader rewrites their notes", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await saveNotes(page, "Anarres is *dry*.")
  await expect(notes(page).locator("em")).toHaveText("dry")
  await expect(notes(page)).not.toContainText("cold")
  await expect(notes(page)).toHaveCount(1)
})

test("a note made public shows to a visitor on a public log only", async ({
  page,
  request,
}) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await setShown(page, true)
  await page.reload()
  await openEntry(page, TITLE)
  await expect(entries(page).getByLabel(SHOW)).toBeChecked()
  await signOut(page)

  await page.goto("/readers/ada")
  await openEntry(page, TITLE)
  await expect(notes(page).locator("em")).toHaveText("dry")
  await expect(
    page.getByRole("main").locator("form, input, textarea, button")
  ).toHaveCount(0)

  await makePrivate("Ada")
  const hidden = await request.get("/readers/ada")
  expect(hidden.status()).toBe(404)
  expect(await hidden.text()).not.toContain("Anarres")
  await makePublic("Ada")

  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await setShown(page, false)
  expect(await (await request.get("/readers/ada")).text()).not.toContain(
    "Anarres"
  )
})

test("a note can be public from the start, from either add form", async ({
  page,
  request,
}) => {
  await signIn(page, "Grace")
  await makePublic("Grace")
  await page.goto("/add")
  await page.getByLabel("What did you read?").fill("Kindred")
  await page.getByLabel("Notes").fill("Dana deserved better.")
  await page.getByLabel(SHOW).check()
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/readers\/grace$/)

  await page.goto("/add")
  await page.getByLabel("Notes").fill("The House is vast.")
  await page.getByLabel(SHOW).check()
  await page.getByRole("button", { name: "Add details first" }).click()
  await expect(page.getByLabel(SHOW)).toBeChecked()
  await page.getByLabel("Title").fill("Piranesi")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/readers\/grace$/)

  const html = await (await request.get("/readers/grace")).text()
  expect(html).toContain("Dana deserved better.")
  expect(html).toContain("The House is vast.")
})

test("markup in notes is shown as text and runs nothing", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await saveNotes(
    page,
    '<script>window.pwned = 1</script>\n\n<img src="x" onerror="window.pwned = 1">\n\n[a link](javascript:window.pwned=1) and [safe](https://example.com/)\n\n![a picture](/add/lookup?q=dune)'
  )
  const note = notes(page)
  await expect(note).toContainText("a link")
  // An image could make whoever reads the note call the site as themselves.
  await expect(note.locator("script, img")).toHaveCount(0)
  await expect(note.locator("a[href^='javascript']")).toHaveCount(0)
  await expect(note.getByRole("link", { name: "safe" })).toHaveAttribute(
    "href",
    "https://example.com/"
  )
  await expect(note.getByRole("link", { name: "safe" })).toHaveAttribute(
    "rel",
    "nofollow ugc noopener noreferrer"
  )
  await page.reload()
  expect(await page.evaluate(() => "pwned" in window)).toBe(false)
})

test("emptying the notes removes them", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await saveNotes(page, "   ")
  await expect(notes(page)).toHaveCount(0)
  await page.reload()
  await expect(entries(page)).toHaveCount(1)
  await expect(entries(page).getByLabel("Notes")).toHaveValue("")
})
