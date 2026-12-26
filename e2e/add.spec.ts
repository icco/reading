import { expect, type Page } from "@playwright/test"

import { SLOW_MS, test } from "./catalogs"
import { entries, openEntry, resetDatabase, signIn } from "./helpers"

test.describe.configure({ mode: "serial" })
test.beforeAll(async () => {
  await resetDatabase()
})
test.beforeEach(async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/add")
})

function box(page: Page) {
  return page.getByRole("combobox", { name: "What did you read?" })
}

function today(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date()
    const pad = (value: number) => String(value).padStart(2, "0")
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  })
}

test("a title is enough to log a work as finished today", async ({ page }) => {
  await box(page).fill("Meant to Be Yours")
  await box(page).press("Enter")
  await expect(page).toHaveURL(/\/readers\/ada$/)
  const entry = await openEntry(page, "Meant to Be Yours")
  const day = await page.evaluate(() =>
    new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  )
  await expect(entry).toContainText(`Finished ${day}`)
})

test("a long title is logged whole and not looked up", async ({ page }) => {
  const asked: string[] = []
  page.on("request", (request) => {
    if (request.url().includes("/add/lookup")) asked.push(request.url())
  })
  const title = "long ".repeat(80).trim()
  await box(page).focus()
  await page.keyboard.insertText(title)
  await page.waitForTimeout(600)
  await box(page).press("Enter")
  await expect(entries(page).getByText(title, { exact: true })).toBeVisible()
  expect(asked).toEqual([])
})

test("Enter logs the typed title when no suggestion is highlighted", async ({
  page,
}) => {
  await box(page).fill("earthsea")
  await expect(page.getByRole("option")).toHaveCount(2)
  await box(page).press("Enter")
  await expect(
    entries(page).getByText("earthsea", { exact: true })
  ).toBeVisible()
})

test("a title of spaces is refused and keeps what was typed", async ({
  page,
}) => {
  await box(page).fill("   ")
  await page.getByLabel("Notes").fill("Kept.")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Give it a title."
  )
  await expect(box(page)).toHaveValue("   ")
  await expect(page.getByLabel("Notes")).toHaveValue("Kept.")
})

test("notes typed with the title are saved with it", async ({ page }) => {
  await box(page).fill("Noted Once")
  await page.getByLabel("Notes").fill("Worth a *second* read.")
  await box(page).press("Enter")
  const entry = await openEntry(page, "Noted Once")
  await expect(entry.getByRole("article").locator("em")).toHaveText("second")
})

test("a loading sign shows while suggestions are on their way", async ({
  page,
}) => {
  const sign = page.getByRole("progressbar", {
    name: "Looking for suggestions",
  })
  await expect(sign).toHaveCount(0)
  await box(page).fill("dune slow")
  await expect(sign).toBeVisible()
  await expect(page.getByRole("option", { name: /Slow Dune/ })).toBeVisible()
  await expect(sign).toHaveCount(0)
})

test("Add details first opens the full form with the title", async ({
  page,
}) => {
  await box(page).fill("Something Rare")
  await page.getByLabel("Notes").fill("Found in a drawer.")
  await page.getByRole("button", { name: "Add details first" }).click()
  await expect(page.getByLabel("Title")).toHaveValue("Something Rare")
  await expect(page.getByLabel("Notes")).toHaveValue("Found in a drawer.")
  await expect(page.getByLabel("Finished")).toHaveValue("")
})

test("a title with no match shows no list", async ({ page }) => {
  const answered = page.waitForResponse(/\/add\/lookup\?/)
  await box(page).fill("nothing anywhere")
  await answered
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(page.getByRole("status")).toHaveCount(0)
})

test("picking a book suggestion with the keyboard fills the form", async ({
  page,
}) => {
  await box(page).fill("the dispossessed")
  const first = page.getByRole("option").first()
  await expect(first).toContainText("The Dispossessed")
  await expect(first).toContainText("Ursula K. Le Guin")
  await expect(box(page)).toHaveAttribute("aria-expanded", "true")

  await box(page).press("ArrowDown")
  const id = await first.getAttribute("id")
  expect(id).toBeTruthy()
  await expect(box(page)).toHaveAttribute("aria-activedescendant", id ?? "")
  await expect(first).toHaveAttribute("aria-selected", "true")
  await box(page).press("Enter")

  await expect(page.getByLabel("Title")).toHaveValue("The Dispossessed")
  await expect(page.getByLabel("Author")).toHaveValue("Ursula K. Le Guin")
  await expect(page.getByLabel("ISBN")).toHaveValue("9780060503970")
  await expect(page.getByLabel("Link")).toHaveValue(
    "https://openlibrary.org/works/OL59863W"
  )
  await expect(page.getByLabel("Started")).toHaveValue("")
  await expect(page.getByLabel("Finished")).toHaveValue(await today(page))
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/readers\/ada$/)
  await expect(entries(page).first()).toContainText("The Dispossessed")
})

test("a paper suggestion fills the venue and DOI", async ({ page }) => {
  await box(page).fill("attention is all you need")
  await page.getByLabel("Notes").fill("Cited everywhere.")
  const paper = page.getByRole("option", {
    name: /Is Attention All You Need\?/,
  })
  await paper.click()
  await expect(page.getByLabel("DOI")).toHaveValue(
    "10.1007/978-3-031-84300-6_13"
  )
  await expect(page.getByLabel("Venue")).toHaveValue(
    "From Human Attention to Computational Attention"
  )
  await expect(page.getByLabel("Notes")).toHaveValue("Cited everywhere.")
})

test("a slow answer to an older query never replaces a newer one", async ({
  page,
}) => {
  const slowAsked = page.waitForRequest(/\/add\/lookup\?q=dune(\+|%20)slow/)
  await box(page).fill("dune slow")
  await slowAsked
  await box(page).fill("dune fast")
  await expect(page.getByRole("option", { name: /Fast Dune/ })).toBeVisible()
  await page.waitForTimeout(SLOW_MS + 500)
  await expect(page.getByRole("option", { name: /Slow Dune/ })).toHaveCount(0)
  await expect(page.getByRole("option", { name: /Fast Dune/ })).toBeVisible()
})

test("a search over the limit says so", async ({ page }) => {
  await page.route(/\/add\/lookup\?/, (route) =>
    route.fulfill({
      status: 429,
      json: { error: "Too many lookups, try again in a few minutes." },
    })
  )
  await box(page).fill("over the limit")
  await expect(page.getByRole("status")).toHaveText(
    "Too many lookups, try again in a few minutes."
  )
})

test("the form takes focus when it opens", async ({ page }) => {
  await box(page).fill("Focus Me")
  await page.getByRole("button", { name: "Add details first" }).click()
  await expect(page.getByLabel("Title")).toBeFocused()
})

test("arrow keys wrap and Escape closes the list but keeps the text", async ({
  page,
}) => {
  await box(page).fill("earthsea")
  const options = page.getByRole("option")
  await expect(options).toHaveCount(2)
  await box(page).press("ArrowUp")
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true")
  await box(page).press("ArrowDown")
  await expect(options.first()).toHaveAttribute("aria-selected", "true")
  await box(page).press("Escape")
  await expect(box(page)).toHaveAttribute("aria-expanded", "false")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(box(page)).toHaveValue("earthsea")
})
