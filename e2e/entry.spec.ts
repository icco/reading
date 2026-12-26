import { expect, type Page, test } from "@playwright/test"

import {
  addWork,
  entries,
  makePublic,
  openAddForm,
  openEntry,
  resetDatabase,
  signIn,
} from "./helpers"

const TITLE = "The Dispossessed"

function alert(page: Page) {
  return page.getByRole("main").getByRole("alert").filter({ hasText: /./ })
}

async function openEdit(page: Page, title: string) {
  const entry = await openEntry(page, title)
  await entry.getByText("Edit", { exact: true }).click()
  return entry
}

test.describe.configure({ mode: "serial" })
test.beforeAll(async () => {
  await resetDatabase()
  await makePublic("Ada")
})

test("an entry has no page of its own", async ({ page }) => {
  for (const path of ["/works/1", "/works/1/edit"]) {
    expect((await page.goto(path))?.status(), path).toBe(404)
  }
})

test("an entry expands to show its details", async ({ page }) => {
  await signIn(page, "Ada")
  await openAddForm(page)
  await page.getByLabel("Title").fill(TITLE)
  await page.getByLabel("Author").fill("Ursula K. Le Guin")
  await page.getByLabel("Link").fill("https://example.com/dispossessed")
  await page.getByLabel("ISBN").fill("9780061054884")
  await page.getByLabel("Started").fill("2026-02-20")
  await page.getByLabel("Finished").fill("2026-03-05")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/readers\/ada$/)

  const link = page.getByRole("link", { name: "example.com" })
  await expect(link).toBeHidden()
  const entry = await openEntry(page, TITLE)
  await expect(link).toHaveAttribute("href", "https://example.com/dispossessed")
  await expect(entry).toContainText("Ursula K. Le Guin")
  await expect(entry).toContainText("Feb 20, 2026 to Mar 5, 2026")
  await expect(entry.locator("dl")).toContainText("9780061054884")
})

test("an entry shows only the details it has", async ({ page }) => {
  await signIn(page, "Ada")
  await openAddForm(page)
  await page.getByLabel("Title").fill("Attention Is All You Need")
  await page.getByLabel("Venue").fill("NeurIPS 2017")
  await page.getByLabel("DOI").fill("10.5555/3295222.3295349")
  await page.getByLabel("Started").fill("2026-04-01")
  await page.getByRole("button", { name: "Add to the log" }).click()
  const paper = await openEntry(page, "Attention Is All You Need")
  await expect(paper.locator("dl")).toContainText("NeurIPS 2017")
  await expect(
    paper.getByRole("link", { name: "10.5555/3295222.3295349" })
  ).toHaveAttribute("href", "https://doi.org/10.5555/3295222.3295349")
  await expect(paper).toContainText("Started Apr 1, 2026")

  await openAddForm(page)
  await page.getByLabel("Title").fill("A Fic About Tea")
  await page.getByLabel("Fandom").fill("Earthsea")
  await page.getByLabel("Word count").fill("12,000")
  await page.getByRole("button", { name: "Add to the log" }).click()
  const fic = await openEntry(page, "A Fic About Tea")
  await expect(fic.locator("dl")).toContainText("Earthsea")
  await expect(fic.locator("dl")).toContainText("12,000 words")
  await expect(fic.locator("dl")).not.toContainText("ISBN")
})

test("a visitor can expand an entry but not change it", async ({ page }) => {
  await page.goto("/readers/ada")
  const entry = await openEntry(page, TITLE)
  await expect(entry).toContainText("Feb 20, 2026 to Mar 5, 2026")
  await expect(entry.getByRole("link", { name: "example.com" })).toBeVisible()
  const main = page.getByRole("main")
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
})

test("the owner can correct the details and the dates", async ({ page }) => {
  await signIn(page, "Ada")
  const entry = await openEdit(page, TITLE)
  await expect(entry.getByLabel("Title")).toHaveValue(TITLE)
  await expect(entry.getByLabel("ISBN")).toHaveValue("9780061054884")
  await expect(entry.getByLabel("Started")).toHaveValue("2026-02-20")

  await entry.getByLabel("Author").fill("Le Guin")
  await entry.getByLabel("Finished").fill("2026-02-19")
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(alert(page)).toHaveText(
    "The finish date cannot be before the start date."
  )
  await expect(entry.getByLabel("Author")).toHaveValue("Le Guin")
  await expect(entry.getByLabel("Finished")).toHaveValue("2026-02-19")

  await entry.getByLabel("Finished").fill("2026-03-06")
  await entry.getByLabel("Link").fill("javascript:alert(1)")
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(alert(page)).toHaveText(
    "Links must start with http:// or https://."
  )

  await entry.getByLabel("Link").fill("https://example.org/dispossessed")
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(entry.getByText("Saved.")).toBeVisible()
  await expect(alert(page)).toHaveCount(0)
  await expect(entry).toContainText("Feb 20, 2026 to Mar 6, 2026")
  await expect(entry.getByRole("link", { name: "example.org" })).toBeVisible()
  await expect(entry.getByLabel("Author")).toHaveValue("Le Guin")
  await page.reload()
  await expect(entries(page).filter({ hasText: TITLE })).toContainText(
    "Le Guin"
  )
})

test("a title of spaces is refused when editing", async ({ page }) => {
  await signIn(page, "Ada")
  const entry = await openEdit(page, TITLE)
  await entry.getByLabel("Title").fill("   ")
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(alert(page)).toHaveText("Give it a title.")
  await page.reload()
  await expect(entries(page)).toHaveCount(3)
  await expect(entries(page).filter({ hasText: TITLE })).toHaveCount(1)
})

test("changing the finish date moves the entry to that year", async ({
  page,
}) => {
  await signIn(page, "Ada")
  const entry = await openEdit(page, TITLE)
  await entry.getByLabel("Started").fill("2025-05-20")
  await entry.getByLabel("Finished").fill("2025-06-01")
  await entry.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByRole("region", { name: "2025" })).toContainText(
    /The Dispossessed.*Jun 1/s
  )
  await expect(page.getByRole("region", { name: "2026" })).toHaveCount(0)
})

test("markup in a title is shown as text", async ({ page }) => {
  const title = "<script>window.pwned = 1</script><b>bold</b>"
  await signIn(page, "Ada")
  await addWork(page, { title })
  await expect(entries(page).getByText(title, { exact: true })).toBeVisible()
  await page.reload()
  expect(await page.evaluate(() => "pwned" in window)).toBe(false)
})

test("deleting one of two entries with the same title leaves the other", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await addWork(page, { title: TITLE, finished: "2026-11-11" })
  const same = entries(page).filter({ hasText: TITLE })
  await expect(same).toHaveCount(2)
  const entry = await openEntry(page, TITLE)
  await entry.getByText("Delete", { exact: true }).click()
  await entry.getByRole("button", { name: "Delete entry" }).click()
  await expect(same).toHaveCount(1)
  await expect(page.getByRole("region", { name: "2025" })).toContainText(TITLE)
  await expect(page.getByRole("region", { name: "2026" })).toHaveCount(0)
})
