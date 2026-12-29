import { expect, type Page } from "@playwright/test"

import type { Sink } from "../src/lib/testing/smtp-sink"
import {
  addWork,
  fillSignIn,
  nav,
  passwords,
  resetDatabase,
  signIn,
  withDatabase,
} from "./helpers"
import { linkIn, test } from "./mail"

const mismatch = "That email and password do not match."
const nameMismatch =
  "That name and password do not match an account waiting for its email to be confirmed."
const password = "a long enough password"

// Signs up from an address of its own and returns the link that was sent.
async function signUpUnconfirmed(
  page: Page,
  mail: Sink,
  from: string,
  name: string,
  email: string
): Promise<string> {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": from })
  await page.goto("/signup")
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByLabel("Password again", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign up" }).click()
  await expect(page).toHaveURL(/\/signup\/sent$/)
  return linkIn((await mail.next(email)).text)
}

async function openEmailStep(page: Page) {
  await page
    .getByRole("main")
    .getByRole("link", { name: "Confirm your email" })
    .click()
  await expect(page).toHaveURL(/\/login\/email$/)
}

async function fillEmailStep(
  page: Page,
  name: string,
  typed: string,
  email: string
) {
  await page.getByLabel("Name").fill(name)
  await page.getByLabel("Password").fill(typed)
  await page.getByLabel("Email").fill(email)
  await page.getByRole("button", { name: "Send link" }).click()
}

function addressOf(name: string): Promise<string | null> {
  return withDatabase(async (sql) => {
    const [reader] = await sql`
      SELECT email FROM readers WHERE lower(name) = lower(${name})`
    return reader.email
  })
}

test.beforeAll(resetDatabase)

test("the account page sends a visitor to sign in", async ({ page }) => {
  await page.goto("/account")
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in" })
  ).toBeVisible()
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  await expect(nav(page).getByRole("link", { name: "Account" })).toHaveCount(0)
})

test("a wrong password is refused", async ({ page }) => {
  await page.goto("/login")
  await fillSignIn(page, "ada@example.com", "not the password")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await expect(nav(page).getByRole("link", { name: "Account" })).toHaveCount(0)
  await fillSignIn(page, "ada@example.com", passwords.Ada)
  await expect(nav(page).getByRole("link", { name: "Account" })).toBeVisible()
})

test("a wrong password keeps the address and clears the password", async ({
  page,
}) => {
  await page.goto("/login")
  await fillSignIn(page, "ada@example.com", "not the password")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await expect(page.getByLabel("Email")).toHaveValue("ada@example.com")
  await expect(page.getByLabel("Password")).toHaveValue("")
})

test("an unknown reader gets the same refusal", async ({ page }) => {
  await page.goto("/login")
  await fillSignIn(page, "mallory@example.com", passwords.Ada)
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
})

test("a name does not sign anyone in", async ({ page }) => {
  await page.goto("/login")
  // The browser would stop a name in an email field before the server saw it.
  await page.locator("form").evaluate((form: HTMLFormElement) => {
    form.noValidate = true
  })
  await fillSignIn(page, "Ada", passwords.Ada)
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await expect(nav(page).getByRole("link", { name: "Account" })).toHaveCount(0)
})

test("the address is matched whatever its case", async ({ page }) => {
  await page.goto("/login")
  await fillSignIn(page, "ADA@Example.com", passwords.Ada)
  await expect(page).toHaveURL(/\/readers\/ada$/)
})

test("five failures lock an address out for a while", async ({ page }) => {
  const email = `mallory-${Date.now()}@example.com`
  await page.goto("/login")
  for (let attempt = 0; attempt < 5; attempt++) {
    await fillSignIn(page, email, `wrong password ${attempt}`)
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
    await page.reload()
  }
  await fillSignIn(page, email, "wrong password again")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Too many attempts. Try again in a few minutes."
  )
})

test("signing in returns to the page that asked", async ({ page }) => {
  await page.goto("/account")
  await fillSignIn(page, "ada@example.com", passwords.Ada)
  await expect(page).toHaveURL(/\/account$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Account" })
  ).toBeVisible()
  await expect(page.getByText("Signed in as Ada.")).toBeVisible()
  await expect(nav(page).getByRole("link", { name: "Add" })).toBeVisible()
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toHaveCount(0)
})

const offSite = [
  "//example.com",
  "https://example.com",
  "/\\example.com",
  "/\t/example.com",
  "/\n/example.com",
  "/a/..//example.com",
]

for (const next of offSite) {
  // Browsers drop tabs and newlines and resolve "..", which turns these into //example.com.
  test(`signing in does not leave the site for ${JSON.stringify(next)}`, async ({
    page,
    baseURL,
  }) => {
    await page.goto(`/login?next=${encodeURIComponent(next)}`)
    await fillSignIn(page, "ada@example.com", passwords.Ada)
    await expect(page).toHaveURL(`${baseURL}/readers/ada`)
  })
}

test("a signed-in reader is not sent off the site either", async ({ page }) => {
  await signIn(page, "Ada")
  for (const next of offSite) {
    const response = await page.request.get(
      `/login?next=${encodeURIComponent(next)}`,
      { maxRedirects: 0 }
    )
    expect(response.status(), next).toBe(307)
    expect(response.headers().location, next).toBe("/")
  }
})

test("signing in lands on the reader's own log", async ({ page }) => {
  await signIn(page, "Ada")
  await expect(page).toHaveURL(/\/readers\/ada$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Ada's reading log" })
  ).toBeVisible()
})

test("a signed-in reader skips the sign-in page", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/login?next=%2Faccount")
  await expect(page).toHaveURL(/\/account$/)
})

test("a made-up session cookie counts as signed out", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "reading_session", value: "garbage", url: baseURL },
  ])
  const response = await page.goto("/")
  expect(response?.status()).toBe(200)
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  await page.goto("/account")
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/)
})

test("the session cookie is hidden from scripts", async ({ page, context }) => {
  await signIn(page, "Ada")
  const cookie = (await context.cookies()).find(
    (candidate) => candidate.name === "reading_session"
  )
  expect(cookie).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
  })
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    "reading_session"
  )
})

test("signing out ends the session on the server", async ({
  page,
  context,
}) => {
  await signIn(page, "Ada")
  const cookies = await context.cookies()
  await page.goto("/account")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  await context.addCookies(cookies)
  await page.goto("/account")
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/)
})

test("changing the password needs the current one and twelve characters", async ({
  page,
}) => {
  await signIn(page, "Grace")
  await page.goto("/account")
  await page.getByLabel("Current password").fill("not the password")
  await page.getByLabel("New password").fill("a new long password")
  await page.getByRole("button", { name: "Change password" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Your current password is wrong."
  )
  await page.getByLabel("Current password").fill(passwords.Grace)
  await page.getByLabel("New password").fill("elevenchars")
  await page.getByRole("button", { name: "Change password" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Use at least 12 characters."
  )
})

test("changing the password replaces it and signs out other browsers", async ({
  page,
  browser,
}) => {
  const fresh = "a new long password"
  const elsewhere = await browser.newContext()
  const other = await elsewhere.newPage()
  await signIn(other, "Grace")
  await signIn(page, "Grace")

  await page.goto("/account")
  await page.getByLabel("Current password").fill(passwords.Grace)
  await page.getByLabel("New password").fill(fresh)
  await page.getByRole("button", { name: "Change password" }).click()
  await expect(page.getByRole("main").getByRole("status")).toHaveText(
    "Password changed."
  )
  await page.reload()
  await expect(page.getByText("Signed in as Grace.")).toBeVisible()

  await other.goto("/account")
  await expect(other).toHaveURL(/\/login\?next=%2Faccount$/)
  await fillSignIn(other, "grace@example.com", passwords.Grace)
  await expect(other.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await fillSignIn(other, "grace@example.com", fresh)
  await expect(other).toHaveURL(/\/account$/)
  await elsewhere.close()
})

test("the redirect to sign in is a real HTTP redirect", async ({ request }) => {
  for (const path of ["/account", "/add"]) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers().location).toBe(
      `/login?next=${encodeURIComponent(path)}`
    )
  }
})

test("a reader who has not confirmed is refused like anyone else and pointed to the email step", async ({
  page,
  mail,
}) => {
  await signUpUnconfirmed(
    page,
    mail,
    "203.0.113.41",
    "Lise",
    "lise@example.com"
  )
  await page.goto("/login")
  await fillSignIn(page, "lise@example.com", password)
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await expect(page).toHaveURL(/\/login$/)
  await expect(nav(page).getByRole("link", { name: "Account" })).toHaveCount(0)

  await openEmailStep(page)
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Confirm your email to sign in",
    })
  ).toBeVisible()
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  expect(await page.content()).not.toContain("lise@example.com")
})

test("a reader locked out before confirming signs in at once after it", async ({
  page,
  mail,
}) => {
  const link = await signUpUnconfirmed(
    page,
    mail,
    "203.0.113.45",
    "Radia",
    "radia@example.com"
  )
  await page.goto("/login")
  const alert = page.getByRole("main").getByRole("alert")
  for (let attempt = 0; attempt < 5; attempt++) {
    await fillSignIn(page, "radia@example.com", password)
    await expect(page.getByLabel("Password")).toHaveValue("")
    await expect(alert).toHaveText(mismatch)
  }
  await page.goto(link)
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await fillSignIn(page, "radia@example.com", password)
  await expect(page).toHaveURL(/\/readers\/radia$/)
})

test("the email step sends a fresh link, to a corrected address", async ({
  page,
  mail,
}) => {
  const first = await signUpUnconfirmed(
    page,
    mail,
    "203.0.113.42",
    "Emmy",
    "emmy@exmaple.com"
  )
  await page.goto("/login")
  await openEmailStep(page)
  await fillEmailStep(page, "Emmy", password, "emmy@example.com")
  await expect(page.getByRole("main").getByRole("status")).toHaveText(
    "Check your email for the link. It works for 24 hours."
  )
  const fresh = linkIn((await mail.next("emmy@example.com")).text)

  await page.goto(first)
  await expect(page.getByRole("main")).toContainText(
    "This link no longer works"
  )
  await page.goto(fresh)
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page).toHaveURL(/\/login\?confirmed=1$/)
  expect(await addressOf("Emmy")).toBe("emmy@example.com")
  await fillSignIn(page, "emmy@example.com", password)
  await expect(page).toHaveURL(/\/readers\/emmy$/)
})

test("the email step checks the password again and the address", async ({
  page,
  mail,
}) => {
  await signUpUnconfirmed(
    page,
    mail,
    "203.0.113.43",
    "Katherine",
    "katherine@example.com"
  )
  const before = mail.count()
  await page.goto("/login/email")
  await fillEmailStep(
    page,
    "Katherine",
    "not the password",
    "katherine@example.org"
  )
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    nameMismatch
  )
  // The browser lets this address through; the site wants a domain with a dot.
  await fillEmailStep(page, "Katherine", password, "katherine@example")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Enter an email address, such as ada@example.com."
  )
  expect(mail.count()).toBe(before)
  expect(await addressOf("Katherine")).toBeNull()
})

test("an account from before addresses meets the email step and keeps its log", async ({
  page,
  mail,
  browser,
}) => {
  const link = await signUpUnconfirmed(
    page,
    mail,
    "203.0.113.44",
    "Dorothy",
    "dorothy@example.com"
  )
  await page.goto(link)
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await fillSignIn(page, "dorothy@example.com", password)
  await expect(page).toHaveURL(/\/readers\/dorothy$/)
  await addWork(page, { title: "Kindred" })
  // As if her account were older than addresses.
  await withDatabase(
    (sql) => sql`UPDATE readers SET email = NULL WHERE name = 'Dorothy'`
  )
  // Her session stops counting at once.
  await page.goto("/account")
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/)
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()

  await openEmailStep(page)
  await fillEmailStep(page, "Dorothy", password, "dorothy@example.net")
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Check your email"
  )
  const fresh = linkIn((await mail.next("dorothy@example.net")).text)

  // Opened where she never signed in: the link confirms the address and leaves
  // the signing in to her password.
  const elsewhere = await browser.newContext()
  const other = await elsewhere.newPage()
  await other.goto(fresh)
  await other.getByRole("button", { name: "Confirm my email" }).click()
  await expect(other).toHaveURL(/\/login\?confirmed=1$/)
  await expect(other.getByRole("main").getByRole("status")).toHaveText(
    "Your email is confirmed. Sign in to open your log."
  )
  await expect(nav(other).getByRole("link", { name: "Sign in" })).toBeVisible()
  expect((await other.request.get("/readers/dorothy")).status()).toBe(404)
  expect(await addressOf("Dorothy")).toBe("dorothy@example.net")

  await fillSignIn(other, "dorothy@example.net", password)
  await expect(other).toHaveURL(/\/readers\/dorothy$/)
  await expect(other.getByRole("main")).toContainText("Kindred")
  await elsewhere.close()

  // The session she started with her password before counts again.
  await page.goto("/account")
  await expect(page.getByText("Signed in as Dorothy.")).toBeVisible()
})

test("the email step is of no use for a reader who has confirmed", async ({
  page,
  mail,
}) => {
  const before = mail.count()
  await page.goto("/login/email")
  await fillEmailStep(page, "Ada", passwords.Ada, "ada@example.org")
  // The same as for a wrong password, so a name is no way to test guesses.
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    nameMismatch
  )
  expect(mail.count()).toBe(before)
  expect(await addressOf("Ada")).toBe("ada@example.com")
})

test("a signed-in reader skips the email step", async ({ page }) => {
  await signIn(page, "Ada")
  await page.goto("/login/email")
  await expect(page).toHaveURL(/\/readers\/ada$/)
})
