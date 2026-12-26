import { expect, type Page, test } from "@playwright/test"

import {
  fillSignIn,
  nav,
  passwords,
  resetDatabase,
  signIn,
  signOut,
  withDatabase,
} from "./helpers"

const password = "a long enough password"
const RULE = "Names are 2 to 30 letters, digits, hyphens or underscores."
const TAKEN = "That name is taken."
const LIMIT = "Too many sign-ups from this address. Try again in an hour."

// The limit counts per address, so each test signs up from its own.
async function from(page: Page, address: string) {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": address })
}

async function fillSignUp(
  page: Page,
  name: string,
  first = password,
  again = first
) {
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByLabel("Password", { exact: true }).fill(first)
  await page.getByLabel("Password again", { exact: true }).fill(again)
  await page.getByRole("button", { name: "Sign up" }).click()
}

// The form empties its password fields once the answer is in, so the message
// read here belongs to the attempt just made.
async function expectRefused(page: Page, message: string) {
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(message)
  await expect(page).toHaveURL(/\/signup$/)
}

function readersNamed(name: string): Promise<number> {
  return withDatabase(async (sql) => {
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM readers WHERE lower(name) = lower(${name})`
    return count
  })
}

test.beforeAll(resetDatabase)

test("a visitor signs up and lands on their own private log", async ({
  page,
}) => {
  await from(page, "203.0.113.11")
  await page.goto("/")
  await page.getByRole("main").getByRole("link", { name: "Sign up" }).click()
  await expect(page).toHaveURL(/\/signup$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign up" })
  ).toBeVisible()
  await fillSignUp(page, "Edsger")
  await expect(page).toHaveURL(/\/readers\/edsger$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Edsger's reading log" })
  ).toBeVisible()
  const main = page.getByRole("main")
  await expect(main).toContainText("Nothing here yet.")
  await expect(main).toContainText("Only you can see this.")
  await expect(nav(page).getByRole("link", { name: "Account" })).toBeVisible()

  await signOut(page)
  expect((await page.request.get("/readers/edsger")).status()).toBe(404)
  await page.goto("/login")
  await fillSignIn(page, "edsger", password)
  await expect(page).toHaveURL(/\/readers\/edsger$/)
})

test("a taken name is refused whatever its case", async ({ page }) => {
  await from(page, "203.0.113.12")
  await page.goto("/signup")
  await fillSignUp(page, "ADA")
  await expectRefused(page, TAKEN)
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("ADA")
  expect(await readersNamed("Ada")).toBe(1)
  await signIn(page, "Ada")
})

test("the rules for names and passwords are enforced", async ({ page }) => {
  await from(page, "203.0.113.13")
  await page.goto("/signup")
  const refused = [
    ["Barbara Liskov", password, password, RULE],
    ["b", password, password, RULE],
    ["barbara.l", password, password, RULE],
    ["..", password, password, RULE],
    ["Barbara", "elevenchars", "elevenchars", "Use at least 12 characters."],
    ["Barbara", password, `${password}x`, "The two passwords do not match."],
  ]
  for (const [name, first, again, message] of refused) {
    await fillSignUp(page, name, first, again)
    await expectRefused(page, message)
  }
  expect(await readersNamed("Barbara")).toBe(0)
  // None of those counted against the address: they never reached the limit.
  await fillSignUp(page, "Barbara")
  await expect(page).toHaveURL(/\/readers\/barbara$/)
})

test("a signed-in reader is sent to their own log", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/signup")
  await expect(page).toHaveURL(/\/readers\/ada$/)
})

test("the sign-in page and the header link to sign-up", async ({ page }) => {
  await page.goto("/login")
  await page.getByRole("main").getByRole("link", { name: "Sign up" }).click()
  await expect(page).toHaveURL(/\/signup$/)
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  await page.getByRole("main").getByRole("link", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await nav(page).getByRole("link", { name: "Sign up" }).click()
  await expect(page).toHaveURL(/\/signup$/)
})

test("two sign-ups for one name at once give it to one of them", async ({
  browser,
}) => {
  const address = { "X-Forwarded-For": "203.0.113.14" }
  const contexts = await Promise.all(
    [0, 1].map(() => browser.newContext({ extraHTTPHeaders: address }))
  )
  const pages = await Promise.all(contexts.map((context) => context.newPage()))
  for (const [index, page] of pages.entries()) {
    await page.goto("/signup")
    await page.getByLabel("Name", { exact: true }).fill(["Twin", "twin"][index])
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByLabel("Password again", { exact: true }).fill(password)
  }
  const landed = await Promise.all(
    pages.map(async (page) => {
      await page.getByRole("button", { name: "Sign up" }).click()
      const own = page.getByRole("heading", { level: 1, name: /reading log$/ })
      const refusal = page.getByRole("main").getByText(TAKEN)
      await expect(own.or(refusal)).toBeVisible()
      return new URL(page.url()).pathname
    })
  )
  expect(landed.sort()).toEqual(["/readers/twin", "/signup"])
  expect(await readersNamed("twin")).toBe(1)
  await Promise.all(contexts.map((context) => context.close()))
})

test("a sixth sign-up attempt in an hour from one address is refused", async ({
  page,
}) => {
  await from(page, "203.0.113.15")
  await page.goto("/signup")
  await fillSignUp(page, "Limit-1")
  await expect(page).toHaveURL(/\/readers\/limit-1$/)
  await signOut(page)

  // Success did not reset the count, and attempts that create nothing count.
  await page.goto("/signup")
  for (const name of ["ADA", "ada", "Grace", "grace"]) {
    await fillSignUp(page, name)
    await expectRefused(page, TAKEN)
  }
  await fillSignUp(page, "Limit-6")
  await expectRefused(page, LIMIT)
  expect(await readersNamed("Limit-6")).toBe(0)
  // The limit answers before the name is looked up.
  await fillSignUp(page, "Ada")
  await expectRefused(page, LIMIT)

  await from(page, "203.0.113.16")
  await fillSignUp(page, "Limit-6")
  await expect(page).toHaveURL(/\/readers\/limit-6$/)
  expect(passwords.Ada).not.toBe(password)
})
