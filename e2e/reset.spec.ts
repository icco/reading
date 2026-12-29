import { expect, type Page } from "@playwright/test"

import type { Sink } from "../src/lib/testing/smtp-sink"
import {
  addReader,
  fillSignIn,
  nav,
  resetDatabase,
  withDatabase,
} from "./helpers"
import { linkIn, test } from "./mail"

const old = "the password before"
const fresh = "a brand new password"
const ANSWER =
  "If that address belongs to an account, we sent a link to it. It works for one hour."
const CHANGED = "Your password is changed. Sign in."
const DEAD = "This link no longer works"
const DEAD_PRESSED = "This link no longer works. Ask for a new one."
const MISMATCH = "That email and password do not match."

// The limit on requests counts per client, so each test asks from its own.
async function from(page: Page, address: string) {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": address })
}

async function askFor(page: Page, email: string) {
  await page.goto("/login/forgot")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByRole("button", { name: "Send reset link" }).click()
}

function answer(page: Page) {
  return page.getByRole("main").getByRole("status")
}

// Asks for a reset and returns the path of the link that was sent.
async function resetLink(
  page: Page,
  mail: Sink,
  email: string
): Promise<string> {
  await askFor(page, email)
  await expect(answer(page)).toHaveText(ANSWER)
  return linkIn((await mail.next(email)).text)
}

async function choose(page: Page, first: string, again = first) {
  await page.getByLabel("New password", { exact: true }).fill(first)
  await page.getByLabel("New password again", { exact: true }).fill(again)
  await page.getByRole("button", { name: "Change password" }).click()
}

function resetLinks(): Promise<number> {
  return withDatabase(async (sql) => {
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM password_tokens`
    return count
  })
}

test.beforeAll(resetDatabase)

test("a reader who forgot their password resets it by email and signs in", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.61")
  await addReader("Jean", old)
  await page.goto("/login")
  await page
    .getByRole("main")
    .getByRole("link", { name: "Forgot your password?" })
    .click()
  await expect(page).toHaveURL(/\/login\/forgot$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Forgot password" })
  ).toBeVisible()
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  // Typed in other letter case. The message goes to the address on the account.
  await page.getByLabel("Email", { exact: true }).fill("JEAN@Example.com")
  await page.getByRole("button", { name: "Send reset link" }).click()
  await expect(answer(page)).toHaveText(ANSWER)

  const message = await mail.next("jean@example.com")
  expect(message.to).toBe("jean@example.com")
  expect(message.subject).toBe("Reset your password for Reading Log")
  expect(message.from).toContain("reading@example.com")
  expect(message.text).toContain("Hello Jean,")

  await page.goto(linkIn(message.text))
  await expect(
    page.getByRole("heading", { level: 1, name: "Choose a new password" })
  ).toBeVisible()
  await expect(page.getByRole("main")).toContainText("Jean's reading log")
  await expect(page.locator("meta[name='robots']")).toHaveAttribute(
    "content",
    "noindex"
  )
  await expect(page.locator("meta[name='referrer']")).toHaveAttribute(
    "content",
    "no-referrer"
  )
  await choose(page, fresh)
  // Nobody is signed in by the link: that takes the new password.
  await expect(page).toHaveURL(/\/login\?reset=1$/)
  await expect(answer(page)).toHaveText(CHANGED)
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()

  await fillSignIn(page, "jean@example.com", old)
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(MISMATCH)
  await fillSignIn(page, "jean@example.com", fresh)
  await expect(page).toHaveURL(/\/readers\/jean$/)
})

test("an address without an account gets the same answer and no message", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.62")
  await addReader("Frances", old)
  const messages = mail.count()
  const links = await resetLinks()
  await askFor(page, "nobody-here@example.com")
  await expect(answer(page)).toHaveText(ANSWER)
  // The next request is handled after that one, so by now it was.
  await resetLink(page, mail, "frances@example.com")
  expect(mail.count()).toBe(messages + 1)
  expect(await resetLinks()).toBe(links + 1)
})

test("opening the link changes nothing, and it works once", async ({
  page,
  mail,
  context,
}) => {
  await from(page, "203.0.113.63")
  await addReader("Kathleen", old)
  const link = await resetLink(page, mail, "kathleen@example.com")
  // What a mail scanner or a link preview does.
  expect((await page.request.get(link)).status()).toBe(200)
  await page.goto("/login")
  await fillSignIn(page, "kathleen@example.com", old)
  await expect(page).toHaveURL(/\/readers\/kathleen$/)

  const other = await context.newPage()
  await other.goto(link)
  await page.goto(link)
  await choose(page, fresh)
  await expect(page).toHaveURL(/\/login\?reset=1$/)

  await page.goto(link)
  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: DEAD })
  ).toBeVisible()
  await expect(main.getByRole("button")).toHaveCount(0)
  await expect(
    main.getByRole("link", { name: "Ask for a new one" })
  ).toHaveAttribute("href", "/login/forgot")

  // The button in a tab that was left open.
  await choose(other, "yet another password")
  await expect(other.getByRole("main").getByRole("alert")).toHaveText(
    DEAD_PRESSED
  )
  await other.close()
  await page.goto("/login")
  await fillSignIn(page, "kathleen@example.com", fresh)
  await expect(page).toHaveURL(/\/readers\/kathleen$/)
})

test("the new password must follow the rules, and the link survives a refusal", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.64")
  await addReader("Marlyn", old)
  await page.goto(await resetLink(page, mail, "marlyn@example.com"))
  const alert = page.getByRole("main").getByRole("alert")
  await choose(page, "elevenchars")
  await expect(alert).toHaveText("Use at least 12 characters.")
  await choose(page, fresh, `${fresh}x`)
  await expect(alert).toHaveText("The two passwords do not match.")
  await expect(page).toHaveURL(/\/reset\?token=/)
  await choose(page, fresh)
  await expect(page).toHaveURL(/\/login\?reset=1$/)
  await fillSignIn(page, "marlyn@example.com", fresh)
  await expect(page).toHaveURL(/\/readers\/marlyn$/)
})

test("a link stops working after one hour", async ({ page, mail }) => {
  await from(page, "203.0.113.65")
  await addReader("Ruth", old)
  const link = await resetLink(page, mail, "ruth@example.com")
  await withDatabase(
    (sql) => sql`
      UPDATE password_tokens SET expires_at = now() - interval '1 second'
      WHERE reader_id = (SELECT id FROM readers WHERE name = 'Ruth')`
  )
  await page.goto(link)
  const main = page.getByRole("main")
  await expect(
    main.getByRole("heading", { level: 1, name: DEAD })
  ).toBeVisible()
  await expect(main.getByRole("button")).toHaveCount(0)
  await page.goto("/login")
  await fillSignIn(page, "ruth@example.com", old)
  await expect(page).toHaveURL(/\/readers\/ruth$/)
})

test("a second link replaces the first", async ({ page, mail }) => {
  await from(page, "203.0.113.66")
  await addReader("Betty", old)
  const first = await resetLink(page, mail, "betty@example.com")
  const second = await resetLink(page, mail, "betty@example.com")
  await page.goto(first)
  await expect(
    page.getByRole("heading", { level: 1, name: DEAD })
  ).toBeVisible()
  await page.goto(second)
  await expect(
    page.getByRole("heading", { level: 1, name: "Choose a new password" })
  ).toBeVisible()
})

test("a reset ends the reader's sessions and a pending address link", async ({
  page,
  mail,
  browser,
}) => {
  await from(page, "203.0.113.67")
  await addReader("Adele", old)
  await page.goto("/login")
  await fillSignIn(page, "adele@example.com", old)
  await expect(page).toHaveURL(/\/readers\/adele$/)
  await page.goto("/account")
  await page.getByLabel("New email", { exact: true }).fill("adele@example.org")
  await page.getByLabel("Your password", { exact: true }).fill(old)
  await page.getByRole("button", { name: "Change email" }).click()
  const addressLink = linkIn((await mail.next("adele@example.org")).text)

  // Somewhere she is not signed in, she resets her password.
  const elsewhere = await browser.newContext({
    extraHTTPHeaders: { "X-Forwarded-For": "203.0.113.67" },
  })
  const other = await elsewhere.newPage()
  await other.goto(await resetLink(other, mail, "adele@example.com"))
  await choose(other, fresh)
  await expect(other).toHaveURL(/\/login\?reset=1$/)
  await elsewhere.close()

  await page.goto("/account")
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/)
  await page.goto(addressLink)
  await expect(page.getByRole("main")).toContainText(DEAD)
})

test("the page answers at once while the mail server is slow, and the message still arrives", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.68")
  await addReader("Margaret", old)
  const messages = mail.count()
  mail.delay(3000)
  try {
    await page.goto("/login/forgot")
    await page.getByLabel("Email", { exact: true }).fill("margaret@example.com")
    await page.getByRole("button", { name: "Send reset link" }).click()
    await expect(answer(page)).toHaveText(ANSWER, { timeout: 1500 })
    // The answer did not wait for the mail server to take the message.
    expect(mail.count()).toBe(messages)
    const message = await mail.next("margaret@example.com", 10_000)
    expect(message.text).toContain("Hello Margaret,")
  } finally {
    mail.delay(0)
  }
})

test("a sixth request in an hour from one client is refused", async ({
  page,
}) => {
  await from(page, "203.0.113.69")
  const alert = page.getByRole("main").getByRole("alert")
  // The browser lets this address through; the site wants a domain with a dot.
  await askFor(page, "nobody@example")
  await expect(alert).toHaveText(
    "Enter an email address, such as ada@example.com."
  )
  // That one counted against nothing: five more go through.
  for (const n of [1, 2, 3, 4, 5]) {
    await askFor(page, `asked-${n}@example.com`)
    await expect(answer(page)).toHaveText(ANSWER)
  }
  await askFor(page, "asked-6@example.com")
  await expect(alert).toHaveText(
    "Too many requests from this address. Try again in an hour."
  )
})

test("the page works the same for a signed-in reader, and the Account page links to it", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.71")
  await addReader("Karen", old)
  await page.goto("/login")
  await fillSignIn(page, "karen@example.com", old)
  await expect(page).toHaveURL(/\/readers\/karen$/)
  await page.goto("/account")
  await page
    .getByRole("main")
    .getByRole("link", { name: "Forgot your password?" })
    .click()
  await expect(page).toHaveURL(/\/login\/forgot$/)
  await expect(
    page.getByRole("heading", { level: 1, name: "Forgot password" })
  ).toBeVisible()
  await page.goto(await resetLink(page, mail, "karen@example.com"))
  await choose(page, fresh)
  await expect(page).toHaveURL(/\/login\?reset=1$/)
  await expect(answer(page)).toHaveText(CHANGED)
})

test("a reset in a browser where another reader is signed in leaves nobody signed in", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.73")
  await addReader("Lynn", old)
  await addReader("Annie", old)
  await page.goto("/login")
  await fillSignIn(page, "lynn@example.com", old)
  await expect(page).toHaveURL(/\/readers\/lynn$/)

  await page.goto(await resetLink(page, mail, "annie@example.com"))
  await expect(page.getByRole("main")).toContainText("Annie's reading log")
  await choose(page, fresh)
  await expect(page).toHaveURL(/\/login\?reset=1$/)
  await expect(answer(page)).toHaveText(CHANGED)
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
  // Lynn's password is as it was.
  await fillSignIn(page, "lynn@example.com", old)
  await expect(page).toHaveURL(/\/readers\/lynn$/)
})

test("a reader locked out by wrong guesses signs in at once after a reset", async ({
  page,
  mail,
}) => {
  await from(page, "203.0.113.72")
  await addReader("Sophie", old)
  await page.goto("/login")
  const alert = page.getByRole("main").getByRole("alert")
  for (let guess = 0; guess < 5; guess++) {
    await fillSignIn(page, "sophie@example.com", `wrong guess ${guess}`)
    // The form empties its password field once the answer is in.
    await expect(page.getByLabel("Password")).toHaveValue("")
    await expect(alert).toHaveText(MISMATCH)
  }
  await fillSignIn(page, "sophie@example.com", old)
  await expect(alert).toHaveText(
    "Too many attempts. Try again in a few minutes."
  )

  await page.goto(await resetLink(page, mail, "sophie@example.com"))
  await choose(page, fresh)
  await expect(page).toHaveURL(/\/login\?reset=1$/)
  await fillSignIn(page, "sophie@example.com", fresh)
  await expect(page).toHaveURL(/\/readers\/sophie$/)
})
