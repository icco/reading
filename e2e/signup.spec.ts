import { expect, type Page } from "@playwright/test"

import type { Sink } from "../src/lib/testing/smtp-sink"
import {
  fillSignIn,
  nav,
  passwords,
  resetDatabase,
  signIn,
  signOut,
  withDatabase,
} from "./helpers"
import { linkIn, test } from "./mail"

const password = "a long enough password"
const RULE = "Names are 2 to 30 letters, digits, hyphens or underscores."
const EMAIL_RULE = "Enter an email address, such as ada@example.com."
const TAKEN = "That name is taken."
const LIMIT = "Too many sign-ups from this address. Try again in an hour."
const DEAD = "This link no longer works"
// Where the link leaves whoever pressed its button: it signs nobody in.
const CONFIRMED = /\/login\?confirmed=1$/

// The limit counts per address, so each test signs up from its own.
async function from(page: Page, address: string) {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": address })
}

async function fillSignUp(
  page: Page,
  name: string,
  email: string,
  first = password,
  again = first
) {
  await page.getByLabel("Name", { exact: true }).fill(name)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(first)
  await page.getByLabel("Password again", { exact: true }).fill(again)
  await page.getByRole("button", { name: "Sign up" }).click()
}

// Signs up and returns the path of the link that was sent.
async function signUp(
  page: Page,
  mail: Sink,
  name: string,
  email: string
): Promise<string> {
  await page.goto("/signup")
  await fillSignUp(page, name, email)
  await expect(page).toHaveURL(/\/signup\/sent$/)
  return linkIn((await mail.next(email)).text)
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

function addressOf(name: string): Promise<string | null> {
  return withDatabase(async (sql) => {
    const [reader] = await sql`
      SELECT email FROM readers WHERE lower(name) = lower(${name})`
    return reader.email
  })
}

test.beforeAll(resetDatabase)

test("a visitor signs up, confirms their address, signs in and lands on their own private log", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.11")
  await page.goto("/")
  await page.getByRole("main").getByRole("link", { name: "Sign up" }).click()
  await expect(page).toHaveURL(/\/signup$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign up" })
  ).toBeVisible()
  await fillSignUp(page, "Edsger", "edsger@example.com")
  await expect(page).toHaveURL(/\/signup\/sent$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Check your email" })
  ).toBeVisible()
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  // Nobody is signed in yet, and the page does not repeat the address.
  expect(await page.content()).not.toContain("edsger@example.com")
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  expect((await page.request.get("/readers/edsger")).status()).toBe(404)

  const message = await mail.next("edsger@example.com")
  expect(message.subject).toBe("Confirm your email for Reading Log")
  expect(message.from).toContain("reading@example.com")
  expect(message.text).toContain("Hello Edsger,")
  await page.goto(linkIn(message.text))
  await expect(
    page.getByRole("heading", { level: 1, name: "Confirm your email" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Confirm my email" }).click()
  // The address is confirmed and nobody is signed in: that takes the password.
  await expect(page).toHaveURL(CONFIRMED)
  const main = page.getByRole("main")
  await expect(main.getByRole("status")).toHaveText(
    "Your email is confirmed. Sign in to open your log."
  )
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  expect(await addressOf("Edsger")).toBe("edsger@example.com")
  expect((await page.request.get("/readers/edsger")).status()).toBe(404)

  await fillSignIn(page, "edsger@example.com", password)
  await expect(page).toHaveURL(/\/readers\/edsger$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Edsger's reading log" })
  ).toBeVisible()
  await expect(main).toContainText("Nothing here yet.")
  await expect(main).toContainText("Only you can see this.")
  await expect(nav(page).getByRole("link", { name: "Account" })).toBeVisible()

  await signOut(page)
  expect((await page.request.get("/readers/edsger")).status()).toBe(404)
})

test("opening the link confirms nothing, and the link works once", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.31")
  const link = await signUp(page, mail, "Hedy", "hedy@example.com")
  // What a mail scanner or a link preview does.
  expect((await page.request.get(link)).status()).toBe(200)
  await page.goto(link)
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  await expect(page.locator("meta[name='referrer']")).toHaveAttribute(
    "content",
    "no-referrer"
  )
  expect(await addressOf("Hedy")).toBeNull()
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()

  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page).toHaveURL(CONFIRMED)
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  expect(await addressOf("Hedy")).toBe("hedy@example.com")

  await page.goto(link)
  const main = page.getByRole("main")
  await expect(main).toContainText(DEAD)
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(main.getByRole("link", { name: "Sign in" })).toBeVisible()
})

test("a link pressed in a tab that was left open after it was used says so", async ({
  page,
  mail,
  context,
}) => {
  await from(page, "203.0.113.32")
  const link = await signUp(page, mail, "Radia", "radia@example.com")
  const other = await context.newPage()
  await other.goto(link)
  await page.goto(link)
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page).toHaveURL(CONFIRMED)
  await other.getByRole("button", { name: "Confirm my email" }).click()
  await expect(other.getByRole("main").getByRole("alert")).toContainText(DEAD)
  await other.close()
})

test("a link stops working after 24 hours", async ({ page, mail }) => {
  await from(page, "203.0.113.33")
  const link = await signUp(page, mail, "Joan", "joan@example.com")
  await withDatabase(
    (sql) => sql`
      UPDATE email_tokens SET expires_at = now() - interval '1 second'
      WHERE email = 'joan@example.com'`
  )
  await page.goto(link)
  const main = page.getByRole("main")
  await expect(main).toContainText(DEAD)
  await expect(main.getByRole("button")).toHaveCount(0)
  expect(await addressOf("Joan")).toBeNull()
})

test("an address that has an account looks like any other until its link is used", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.34")
  await page.goto("/signup")
  await fillSignUp(page, "Mary", "ADA@example.com")
  await expect(page).toHaveURL(/\/signup\/sent$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Check your email" })
  ).toBeVisible()
  expect(await page.content()).not.toMatch(/ada@example\.com/i)

  const message = await mail.next("ada@example.com")
  await page.goto(linkIn(message.text))
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "This address already belongs to another account. Sign in to that one instead."
  )
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  expect(await addressOf("Mary")).toBeNull()
  expect(await addressOf("Ada")).toBe("ada@example.com")
})

test("a taken name is refused whatever its case", async ({ page }) => {
  await from(page, "203.0.113.12")
  await page.goto("/signup")
  await fillSignUp(page, "ADA", "ada2@example.com")
  await expectRefused(page, TAKEN)
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("ADA")
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "ada2@example.com"
  )
  expect(await readersNamed("Ada")).toBe(1)
  await signIn(page, "Ada")
})

test("the rules for names, addresses and passwords are enforced", async ({
  page,
}) => {
  await from(page, "203.0.113.13")
  await page.goto("/signup")
  const email = "barbara@example.com"
  const refused = [
    ["Barbara Liskov", email, password, password, RULE],
    ["b", email, password, password, RULE],
    ["barbara.l", email, password, password, RULE],
    ["..", email, password, password, RULE],
    // The browser lets this one through; the site wants a domain with a dot.
    ["Barbara", "barbara@example", password, password, EMAIL_RULE],
    [
      "Barbara",
      email,
      "elevenchars",
      "elevenchars",
      "Use at least 12 characters.",
    ],
    [
      "Barbara",
      email,
      password,
      `${password}x`,
      "The two passwords do not match.",
    ],
  ]
  for (const [name, address, first, again, message] of refused) {
    await fillSignUp(page, name, address, first, again)
    await expectRefused(page, message)
  }
  expect(await readersNamed("Barbara")).toBe(0)
  // None of those counted against the address: they never reached the limit.
  await fillSignUp(page, "Barbara", email)
  await expect(page).toHaveURL(/\/signup\/sent$/)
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
  mail,
}) => {
  const address = { "X-Forwarded-For": "203.0.113.14" }
  const contexts = await Promise.all(
    [0, 1].map(() => browser.newContext({ extraHTTPHeaders: address }))
  )
  const pages = await Promise.all(contexts.map((context) => context.newPage()))
  for (const [index, page] of pages.entries()) {
    await page.goto("/signup")
    await page.getByLabel("Name", { exact: true }).fill(["Twin", "twin"][index])
    await page
      .getByLabel("Email", { exact: true })
      .fill(`twin${index}@example.com`)
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByLabel("Password again", { exact: true }).fill(password)
  }
  const landed = await Promise.all(
    pages.map(async (page) => {
      await page.getByRole("button", { name: "Sign up" }).click()
      const sent = page.getByRole("heading", { name: "Check your email" })
      const refusal = page.getByRole("main").getByText(TAKEN)
      await expect(sent.or(refusal)).toBeVisible()
      return new URL(page.url()).pathname
    })
  )
  expect(landed.sort()).toEqual(["/signup", "/signup/sent"])
  expect(await readersNamed("twin")).toBe(1)
  expect(mail.count()).toBeGreaterThan(0)
  await Promise.all(contexts.map((context) => context.close()))
})

test("a sixth sign-up attempt in an hour from one address is refused", async ({
  page,
}) => {
  await from(page, "203.0.113.15")
  await page.goto("/signup")
  await fillSignUp(page, "Limit-1", "limit-1@example.com")
  await expect(page).toHaveURL(/\/signup\/sent$/)

  // Success did not reset the count, and attempts that create nothing count.
  await page.goto("/signup")
  for (const name of ["ADA", "ada", "Grace", "grace"]) {
    await fillSignUp(page, name, "limit-x@example.com")
    await expectRefused(page, TAKEN)
  }
  await fillSignUp(page, "Limit-6", "limit-6@example.com")
  await expectRefused(page, LIMIT)
  expect(await readersNamed("Limit-6")).toBe(0)
  // The limit answers before the name is looked up.
  await fillSignUp(page, "Ada", "limit-x@example.com")
  await expectRefused(page, LIMIT)

  await from(page, "203.0.113.16")
  await fillSignUp(page, "Limit-6", "limit-6@example.com")
  await expect(page).toHaveURL(/\/signup\/sent$/)
  expect(passwords.Ada).not.toBe(password)
})

test("a fourth message to one address is refused, and its sign-up undone", async ({
  page,
}) => {
  await from(page, "203.0.113.17")
  for (const name of ["Flood-1", "Flood-2", "Flood-3"]) {
    await page.goto("/signup")
    await fillSignUp(page, name, "Flood@example.com")
    await expect(page).toHaveURL(/\/signup\/sent$/)
  }
  await page.goto("/signup")
  await fillSignUp(page, "Flood-4", "flood@example.com")
  await expectRefused(
    page,
    "Too many messages were sent. Try again in an hour."
  )
  expect(await readersNamed("Flood-4")).toBe(0)
  expect(await readersNamed("Flood-3")).toBe(1)
})

test("when the mail server is down, sign-up says so and the name stays free", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.18")
  await mail.stop()
  try {
    await page.goto("/signup")
    await fillSignUp(page, "Offline", "offline@example.com")
    await expectRefused(
      page,
      "The confirmation email could not be sent. Try again later."
    )
    expect(await readersNamed("Offline")).toBe(0)
  } finally {
    await mail.start()
  }
  const link = await signUp(page, mail, "Offline", "offline@example.com")
  await page.goto(link)
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page).toHaveURL(CONFIRMED)
})

test("the name of a sign-up that was never confirmed is free once its link has expired", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.19")
  await signUp(page, mail, "Stale", "stale1@example.com")
  await page.goto("/signup")
  await fillSignUp(page, "stale", "stale2@example.com")
  await expectRefused(page, TAKEN)

  await withDatabase(
    (sql) => sql`
      UPDATE email_tokens SET expires_at = now() - interval '1 second'
      WHERE email = 'stale1@example.com'`
  )
  const link = await signUp(page, mail, "stale", "stale2@example.com")
  expect(await readersNamed("stale")).toBe(1)
  await page.goto(link)
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page).toHaveURL(CONFIRMED)
  expect(await addressOf("stale")).toBe("stale2@example.com")
})
