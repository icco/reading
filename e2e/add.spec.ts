import { expect, type Page } from "@playwright/test"

import { SLOW_MS, test } from "./catalogs"
import { resetDatabase, signIn } from "./helpers"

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

test("picking a book suggestion with the keyboard fills the form", async ({
  page,
}) => {
  await box(page).fill("the dispossessed")
  const first = page.getByRole("option").first()
  await expect(first).toContainText("The Dispossessed")
  await expect(first).toContainText("Ursula K. Le Guin")
  await expect(first).toContainText("Book")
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
  await expect(page).toHaveURL(/\/works\/\d+$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "The Dispossessed" })
  ).toBeVisible()
})

test("a paper suggestion fills the venue and DOI", async ({ page }) => {
  await box(page).fill("attention is all you need")
  const paper = page.getByRole("option", {
    name: /Is Attention All You Need\?/,
  })
  await expect(paper).toContainText("Paper")
  await paper.click()
  await expect(page.getByLabel("Kind")).toHaveValue("paper")
  await expect(page.getByLabel("DOI")).toHaveValue(
    "10.1007/978-3-031-84300-6_13"
  )
  await expect(page.getByLabel("Venue")).toHaveValue(
    "From Human Attention to Computational Attention"
  )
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

test("the highlighted row stays put when suggestions arrive", async ({
  page,
}) => {
  await box(page).fill("the dispossessed")
  await box(page).press("ArrowUp")
  await expect(
    page.getByRole("option", { name: "None of these" })
  ).toHaveAttribute("aria-selected", "true")
  await expect(page.getByRole("option").first()).toContainText(
    "The Dispossessed"
  )
  await expect(
    page.getByRole("option", { name: "None of these" })
  ).toHaveAttribute("aria-selected", "true")
  await box(page).press("Enter")
  await expect(page.getByLabel("Title")).toHaveValue("the dispossessed")
  await expect(page.getByLabel("Author")).toHaveValue("")
})

test("None of these opens the empty form with the typed title", async ({
  page,
}) => {
  await box(page).fill("the dispossessed")
  await expect(page.getByRole("option").first()).toContainText(
    "The Dispossessed"
  )
  await page.getByRole("option", { name: "None of these" }).click()
  await expect(page.getByLabel("Title")).toHaveValue("the dispossessed")
  await expect(page.getByLabel("Author")).toHaveValue("")
  await expect(page.getByLabel("Finished")).toHaveValue("")
  await expect(page.getByLabel("Started")).toHaveValue("")
})

test("Fill it in yourself opens the empty form with the typed text", async ({
  page,
}) => {
  await box(page).fill("Something Rare")
  await page.getByRole("button", { name: "Fill it in yourself" }).click()
  await expect(page.getByLabel("Title")).toHaveValue("Something Rare")
  await expect(page.getByLabel("Finished")).toHaveValue("")
})

test("a query with no match says so and still offers None of these", async ({
  page,
}) => {
  await box(page).fill("nothing anywhere")
  await expect(page.getByRole("status")).toHaveText("No matches")
  await expect(
    page.getByRole("option", { name: "None of these" })
  ).toBeVisible()
})

test("No matches waits for the search to finish", async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(/\/add\/lookup\?/, async (route) => {
    await held
    await route.fulfill({ json: { suggestions: [] } })
  })
  await box(page).fill("nothing held back")
  await expect(page.getByRole("status")).toHaveText("Searching")
  await page.waitForTimeout(1500)
  await expect(page.getByRole("status")).toHaveText("Searching")
  release()
  await expect(page.getByRole("status")).toHaveText("No matches")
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

test("searching AO3 opens its results and a fanfic form with the title", async ({
  context,
  page,
}) => {
  await context.route("https://archiveofourown.org/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>AO3</title>" })
  )
  await box(page).fill("nothing anywhere")
  await expect(page.getByRole("status")).toHaveText("No matches")
  await box(page).press("ArrowDown")
  await expect(
    page.getByRole("option", { name: "Search AO3 for “nothing anywhere”" })
  ).toHaveAttribute("aria-selected", "true")
  const opened = context.waitForEvent("page")
  await box(page).press("Enter")
  await expect(await opened).toHaveURL(
    "https://archiveofourown.org/works/search?work_search%5Bquery%5D=nothing+anywhere"
  )
  await expect(page.getByLabel("Kind")).toHaveValue("fanfic")
  await expect(page.getByLabel("Title")).toHaveValue("nothing anywhere")
  await expect(page.getByLabel("Link")).toHaveValue("")
  await expect(page.getByLabel("Finished")).toHaveValue(await today(page))
})

test("the form takes focus when it opens", async ({ page }) => {
  await box(page).fill("Focus Me")
  await page.getByRole("button", { name: "Fill it in yourself" }).click()
  await expect(page.getByLabel("Title")).toBeFocused()
})

test("arrow keys wrap and Escape closes the list but keeps the text", async ({
  page,
}) => {
  await box(page).fill("the dispossessed")
  const options = page.getByRole("option")
  await expect(options.first()).toContainText("The Dispossessed")
  const count = await options.count()
  await box(page).press("ArrowUp")
  await expect(options.nth(count - 1)).toHaveAttribute("aria-selected", "true")
  await expect(options.nth(count - 1)).toHaveText("None of these")
  await box(page).press("ArrowDown")
  await expect(options.first()).toHaveAttribute("aria-selected", "true")
  await box(page).press("Escape")
  await expect(box(page)).toHaveAttribute("aria-expanded", "false")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(box(page)).toHaveValue("the dispossessed")
})
