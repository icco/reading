import { expect, type Page, test } from "@playwright/test"

import {
  addWork,
  makePublic,
  openAddForm,
  resetDatabase,
  signIn,
} from "./helpers"

let book = ""

function readings(page: Page) {
  return page.getByRole("region", { name: "Readings" }).locator("> ul > li")
}

function alert(page: Page) {
  return page.getByRole("main").getByRole("alert").filter({ hasText: /./ })
}

test.describe.configure({ mode: "serial" })
test.beforeAll(async () => {
  await resetDatabase()
  await makePublic("Ada")
})

for (const id of ["abc", "999999", "0", "1.5", "99999999999", "1%20"]) {
  test(`there is no work at /works/${id}`, async ({ page }) => {
    const response = await page.goto(`/works/${id}`)
    expect(response?.status()).toBe(404)
    const edit = await page.goto(`/works/${id}/edit`)
    expect(edit?.status()).toBe(404)
  })
}

test("a book's page shows its details and readings", async ({ page }) => {
  await signIn(page, "Ada")
  await openAddForm(page)
  await page.getByLabel("Title").fill("The Dispossessed")
  await page.getByLabel("Author").fill("Ursula K. Le Guin")
  await page.getByLabel("Link").fill("https://example.com/dispossessed")
  await page.getByLabel("ISBN").fill("9780061054884")
  await page.getByLabel("Started").fill("2026-02-20")
  await page.getByLabel("Finished").fill("2026-03-05")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/works\/\d+$/)
  book = new URL(page.url()).pathname

  await expect(
    page.getByRole("heading", { level: 1, name: "The Dispossessed" })
  ).toBeVisible()
  await expect(page).toHaveTitle(/^The Dispossessed \| /)
  const main = page.getByRole("main")
  await expect(main).toContainText("Ursula K. Le Guin")
  await expect(main).toContainText("Book")
  await expect(main.getByRole("link", { name: "example.com" })).toHaveAttribute(
    "href",
    "https://example.com/dispossessed"
  )
  await expect(main).toContainText("ISBN")
  await expect(main).toContainText("9780061054884")
  await expect(readings(page)).toHaveText([/^Feb 20, 2026 to Mar 5, 2026/])
  await expect(
    main.getByRole("link", { name: "Ada's reading log" })
  ).toHaveAttribute("href", "/readers/ada")
})

test("a paper and a fic show the fields of their kind", async ({ page }) => {
  await signIn(page, "Ada")
  await openAddForm(page)
  await page.getByLabel("Kind").selectOption({ label: "Paper" })
  await page.getByLabel("Title").fill("Attention Is All You Need")
  await page.getByLabel("Venue").fill("NeurIPS 2017")
  await page.getByLabel("DOI").fill("10.5555/3295222.3295349")
  await page.getByLabel("Started").fill("2026-04-01")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/works\/\d+$/)
  const main = page.getByRole("main")
  await expect(main).toContainText("NeurIPS 2017")
  await expect(
    main.getByRole("link", { name: "10.5555/3295222.3295349" })
  ).toHaveAttribute("href", "https://doi.org/10.5555/3295222.3295349")
  await expect(readings(page)).toContainText(["Started Apr 1, 2026"])

  await openAddForm(page)
  await page.getByLabel("Kind").selectOption({ label: "Fanfic" })
  await page.getByLabel("Title").fill("A Fic About Tea")
  await page.getByLabel("Fandom").fill("Earthsea")
  await page.getByLabel("Word count").fill("12,000")
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/works\/\d+$/)
  await expect(main).toContainText("Earthsea")
  await expect(main).toContainText("12,000 words")
  await expect(readings(page)).toContainText(["Reading now"])
  await expect(main).not.toContainText("ISBN")
})

test("a visitor sees the page without any way to change it", async ({
  page,
}) => {
  await page.goto(book)
  await expect(
    page.getByRole("heading", { level: 1, name: "The Dispossessed" })
  ).toBeVisible()
  await expect(readings(page)).toContainText(["Mar 5, 2026"])
  const main = page.getByRole("main")
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.locator("form, input, textarea")).toHaveCount(0)
  await expect(main.getByRole("link", { name: "Edit details" })).toHaveCount(0)
  await page.goto(`${book}/edit`)
  await expect(page).toHaveURL(/\/login\?next=/)
})

test("another reader's same title is a separate work", async ({ page }) => {
  await signIn(page, "Grace")
  const hers = await addWork(page, {
    title: "The Dispossessed",
    author: "Ursula K. Le Guin",
    finished: "2026-06-10",
  })
  expect(hers).not.toBe(book)
  await expect(readings(page)).toHaveText([/Finished Jun 10, 2026/])
  await page.goto(book)
  await expect(readings(page)).toHaveText([/Feb 20, 2026 to Mar 5, 2026/])
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0)
})

test("changing the finish date moves the reading to that year", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await page.goto(book)
  const mine = readings(page)
  await mine.getByText("Edit dates", { exact: true }).click()
  await expect(mine.getByLabel("Started")).toHaveValue("2026-02-20")
  await mine.getByLabel("Started").fill("2025-05-20")
  await mine.getByLabel("Finished").fill("2025-06-01")
  await mine.getByRole("button", { name: "Save dates" }).click()
  await expect(readings(page)).toContainText(["May 20, 2025 to Jun 1, 2025"])
  await page.goto("/readers/ada?kind=book")
  await expect(
    page.getByRole("region", { name: "2025" }).getByRole("listitem")
  ).toContainText([/The Dispossessed.*Jun 1/s])
  await expect(page.getByRole("region", { name: "2026" })).toHaveCount(0)
})

test("a finish before the start is refused when editing", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  const mine = readings(page)
  await mine.getByText("Edit dates", { exact: true }).click()
  await mine.getByLabel("Finished").fill("2025-05-19")
  await mine.getByRole("button", { name: "Save dates" }).click()
  await expect(alert(page)).toHaveText(
    "The finish date cannot be before the start date."
  )
  await expect(mine.getByLabel("Started")).toHaveValue("2025-05-20")
  await expect(mine.getByLabel("Finished")).toHaveValue("2025-05-19")
  await page.goto(book)
  await expect(readings(page)).toContainText(["May 20, 2025 to Jun 1, 2025"])
})

test("a reader can log a re-read", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  const form = page.getByRole("region", { name: "Log a reading" })
  await form.getByLabel("Finished").fill("2026-11-11")
  await form.getByRole("button", { name: "Log my reading" }).click()
  await expect(readings(page)).toContainText([
    "May 20, 2025 to Jun 1, 2025",
    "Finished Nov 11, 2026",
  ])
})

test("the owner can correct the details", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  await page.getByRole("link", { name: "Edit details" }).click()
  await expect(page).toHaveURL(new RegExp(`${book}/edit$`))
  await expect(page.getByLabel("Title")).toHaveValue("The Dispossessed")
  await expect(page.getByLabel("ISBN")).toHaveValue("9780061054884")
  await expect(page.getByLabel("Started")).toHaveCount(0)

  await page.getByLabel("Title").fill("   ")
  await page.getByLabel("Author").fill("Le Guin")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(alert(page)).toHaveText("Give it a title.")
  await expect(page.getByLabel("Author")).toHaveValue("Le Guin")

  await page.getByLabel("Link").fill("javascript:alert(1)")
  await page.getByLabel("Title").fill("The Dispossessed: An Ambiguous Utopia")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(alert(page)).toHaveText(
    "Links must start with http:// or https://."
  )

  await page.getByLabel("Link").fill("https://example.com/dispossessed")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page).toHaveURL(new RegExp(`${book}$`))
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "The Dispossessed: An Ambiguous Utopia",
    })
  ).toBeVisible()
  await expect(page.getByRole("main")).toContainText("Le Guin")
  await expect(page.getByRole("main")).toContainText("9780061054884")
  await expect(readings(page)).toHaveCount(2)
})

test("markup in a title is shown as text", async ({ page }) => {
  const title = "<script>window.pwned = 1</script><b>bold</b>"
  await signIn(page, "Ada")
  const path = await addWork(page, { title })
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title)
  expect(await page.evaluate(() => "pwned" in window)).toBe(false)
  await page.goto("/readers/ada")
  await expect(page.getByRole("link", { name: title })).toHaveAttribute(
    "href",
    path
  )
  expect(await page.evaluate(() => "pwned" in window)).toBe(false)
})

test("deleting a reading keeps the work while another reading remains", async ({
  page,
}) => {
  await signIn(page, "Ada")
  await page.goto(book)
  await expect(readings(page)).toHaveCount(2)
  const mine = readings(page).first()
  await mine.getByText("Delete", { exact: true }).click()
  await expect(mine).not.toContainText("the entry goes too")
  await mine.getByRole("button", { name: "Delete reading" }).click()
  await expect(readings(page)).toHaveCount(1)
  await expect(page).toHaveURL(new RegExp(`${book}$`))
})

test("deleting the last reading removes the work", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto(book)
  const mine = readings(page)
  await mine.getByText("Delete", { exact: true }).click()
  await expect(mine).toContainText("the entry goes too")
  await mine.getByRole("button", { name: "Delete reading" }).click()
  await expect(page).toHaveURL(/\/readers\/ada$/)
  await expect(
    page.getByRole("link", { name: "The Dispossessed: An Ambiguous Utopia" })
  ).toHaveCount(0)
  const response = await page.goto(book)
  expect(response?.status()).toBe(404)
})

test("an edit that matches another of the reader's entries folds the two into one", async ({
  page,
}) => {
  await signIn(page, "Ada")
  const kept = await addWork(page, {
    title: "Kindred",
    author: "Octavia E. Butler",
    finished: "2024-03-02",
  })
  const typo = await addWork(page, {
    title: "Kindrid",
    author: "Octavia E. Butler",
    finished: "2023-07-09",
  })
  expect(typo).not.toBe(kept)

  await page.getByRole("link", { name: "Edit details" }).click()
  await page.getByLabel("Title").fill("kindred")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page).toHaveURL(new RegExp(`${kept}$`))
  await expect(
    page.getByRole("heading", { level: 1, name: "Kindred" })
  ).toBeVisible()
  await expect(readings(page)).toHaveText([
    /Finished Mar 2, 2024/,
    /Finished Jul 9, 2023/,
  ])

  const gone = await page.goto(typo)
  expect(gone?.status()).toBe(404)
  await page.goto("/readers/ada")
  await expect(page.getByRole("link", { name: "Kindrid" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Kindred" })).toHaveCount(2)
})
