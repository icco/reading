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

function kind(page: Page, name: "Book" | "Paper" | "Fanfic") {
  return page.getByRole("radio", { name })
}

test("a title and a kind are enough to log a work as finished today", async ({
  page,
}) => {
  await box(page).fill("Meant to Be Yours")
  await kind(page, "Fanfic").check()
  await kind(page, "Fanfic").press("Enter")
  await expect(page).toHaveURL(/\/works\/\d+$/)
  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: "Meant to Be Yours" })
  ).toBeVisible()
  await expect(main).toContainText("Fanfic")
  const day = await page.evaluate(() =>
    new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  )
  await expect(main).toContainText(day)
})

test("Enter logs the typed title when no suggestion is highlighted", async ({
  page,
}) => {
  await kind(page, "Book").check()
  await box(page).fill("earthsea")
  await expect(page.getByRole("option")).toHaveCount(2)
  await box(page).press("Enter")
  await expect(
    page.getByRole("heading", { level: 1, name: "earthsea" })
  ).toBeVisible()
})

test("logging asks for a kind first", async ({ page }) => {
  await box(page).fill("No Kind Yet")
  await box(page).press("Enter")
  await expect(page.locator("input[type=radio]:invalid")).toHaveCount(3)
  await expect(page).toHaveURL(/\/add$/)
})

test("a refused title keeps the kind that was picked", async ({ page }) => {
  await box(page).fill("   ")
  await kind(page, "Paper").check()
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Give it a title."
  )
  await expect(kind(page, "Paper")).toBeChecked()
})

test("Add details first opens the form with the title and kind", async ({
  page,
}) => {
  await box(page).fill("Something Rare")
  await kind(page, "Fanfic").check()
  await page.getByRole("button", { name: "Add details first" }).click()
  await expect(page.getByLabel("Title")).toHaveValue("Something Rare")
  await expect(page.getByLabel("Kind")).toHaveValue("fanfic")
  await expect(page.getByLabel("Finished")).toHaveValue("")
})

test("a title with no match shows no list", async ({ page }) => {
  const answered = page.waitForResponse(/\/add\/lookup\?/)
  await box(page).fill("nothing anywhere")
  await answered
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(page.getByRole("status")).toHaveCount(0)
})

test("picking Fanfic hides book and paper suggestions", async ({ page }) => {
  await box(page).fill("earthsea")
  await expect(page.getByRole("option")).toHaveCount(2)
  await kind(page, "Fanfic").check()
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await kind(page, "Book").check()
  await expect(page.getByRole("option")).toHaveCount(2)
})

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
