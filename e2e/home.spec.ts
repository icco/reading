import { expect, test } from "@playwright/test"

test("the home page tells a visitor what the site is", async ({ page }) => {
  await page.goto("/")
  const main = page.getByRole("main")
  await expect(
    page.getByRole("heading", { level: 1, name: "Reading Log" })
  ).toBeVisible()
  await expect(main.getByRole("term")).toHaveText([
    "Add in one line",
    "A list by year",
    "Notes, private or shared",
    "Private until you say so",
  ])
  await expect(main.getByRole("definition")).toContainText([
    "Open Library",
    "grouped by year",
    "Markdown",
    "visible only to you",
  ])
  await expect(main.getByRole("link", { name: "Sign up" })).toHaveAttribute(
    "href",
    "/signup"
  )
  await expect(main.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/login"
  )
})
