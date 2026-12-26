import { expect, type Page, test } from "@playwright/test"

import {
  addWork,
  fillWork,
  makePublic,
  nav,
  openAddForm,
  resetDatabase,
  signIn,
} from "./helpers"

const book = {
  title: "The Dispossessed",
  author: "Ursula K. Le Guin",
  finished: "2026-03-05",
}
const paper = {
  title: "Attention Is All You Need",
  author: "Vaswani et al.",
} as const
const fic = {
  title: "A Fic About Tea",
  author: "teapot",
  finished: "2025-12-31",
} as const

function section(page: Page, name: string) {
  return page.getByRole("region", { name, exact: true })
}

function rows(page: Page) {
  return page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.locator("a[href^='/works/']") })
}

test.describe.configure({ mode: "serial" })
test.beforeAll(async () => {
  await resetDatabase()
  await makePublic("Ada")
})

test("adding needs a signed-in reader", async ({ page }) => {
  await page.goto("/add")
  await expect(page).toHaveURL(/\/login\?next=%2Fadd$/)
})

test("an empty log says so", async ({ page }) => {
  await page.goto("/readers/ada")
  const main = page.getByRole("main")
  await expect(
    page.getByRole("heading", { level: 1, name: "Ada's reading log" })
  ).toBeVisible()
  await expect(page).toHaveTitle(/^Ada's reading log \| /)
  await expect(main.getByText("Nothing here yet.")).toBeVisible()
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0)
  await expect(main.locator("a[href='/add']")).toHaveCount(0)

  await signIn(page, "Ada")
  await page.goto("/readers/ada")
  await expect(main.getByText("Nothing here yet.")).toBeVisible()
  await expect(main.getByRole("link", { name: "Add" })).toHaveAttribute(
    "href",
    "/add"
  )
})

test("a title of spaces is refused and the form keeps what was typed", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await openAddForm(page)
  await fillWork(page, { title: "   ", author: "teapot" })
  await page.getByLabel("Fandom").fill("Earthsea")
  await page.getByLabel("Finished").fill("2025-12-31")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Give it a title."
  )
  await expect(page.getByLabel("Author")).toHaveValue("teapot")
  await expect(page.getByLabel("Fandom")).toHaveValue("Earthsea")
  await expect(page.getByLabel("Finished")).toHaveValue("2025-12-31")
})

test("a finish before the start is refused", async ({ page }) => {
  await signIn(page, "Ada")
  await openAddForm(page)
  await fillWork(page, {
    title: "Backwards",
    started: "2026-03-05",
    finished: "2026-03-04",
  })
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "The finish date cannot be before the start date."
  )
  await page.goto("/readers/ada")
  await expect(page.getByText("Nothing here yet.")).toBeVisible()
})

test("readings are grouped by the year they were finished", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await addWork(page, book)
  await addWork(page, paper)
  await addWork(page, fic)
  await page.goto("/readers/ada")
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Reading now",
    "2026",
    "2025",
  ])
  const now = section(page, "Reading now")
  await expect(now.getByRole("listitem")).toHaveCount(1)
  await expect(now.getByRole("listitem")).toContainText([
    /Attention Is All You Need.*Vaswani et al\./s,
  ])
  await expect(section(page, "2026").getByRole("listitem")).toContainText([
    /The Dispossessed.*Ursula K\. Le Guin.*Mar 5/s,
  ])
  await expect(section(page, "2025").getByRole("listitem")).toContainText([
    /A Fic About Tea.*teapot.*Dec 31/s,
  ])
  await expect(page.getByText("Nothing here yet.")).toHaveCount(0)
})

test("a public log is readable by a visitor", async ({ page }) => {
  await page.goto("/readers/ada")
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  await expect(rows(page)).toHaveCount(3)
  await expect(
    page.getByRole("link", { name: "The Dispossessed" })
  ).toHaveAttribute("href", /^\/works\/\d+$/)
})

test("the home page welcomes a visitor and lists nothing", async ({ page }) => {
  for (const path of ["/", "/?reader=ada"]) {
    await page.goto(path)
    const main = page.getByRole("main")
    await expect(main.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      "/signup"
    )
    await expect(main.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login"
    )
    await expect(rows(page)).toHaveCount(0)
    await expect(main).not.toContainText("The Dispossessed")
  }
  await expect(nav(page).getByRole("link")).toHaveText([
    "Reading Log",
    "Sign in",
    "Sign up",
  ])
})

test("the home page sends a reader to their own log", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/")
  await expect(page).toHaveURL(/\/readers\/ada$/)
  await expect(rows(page)).toHaveCount(3)
})

test("the header links to my log", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/add")
  await expect(nav(page).getByRole("link")).toHaveText([
    "Reading Log",
    "My log",
    "Add",
    "Account",
  ])
  await nav(page).getByRole("link", { name: "My log" }).click()
  await expect(page).toHaveURL(/\/readers\/ada$/)
})

test("adding the same work again logs a reading, not a second work", async ({
  page,
}) => {
  await signIn(page, "Ada")
  const first = await addWork(page, { ...book, finished: "2020-01-02" })
  const again = await addWork(page, {
    title: " the dispossessed ",
    author: "URSULA K. LE GUIN",
    finished: "2021-01-02",
  })
  expect(again).toBe(first)
  await page.goto("/readers/ada")
  await expect(rows(page)).toHaveCount(5)
  const links = page.getByRole("link", { name: "The Dispossessed" })
  await expect(links).toHaveCount(3)
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute("href", first)
  }
})
