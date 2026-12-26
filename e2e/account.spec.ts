import { expect, type Page } from "@playwright/test"

import {
  addWork,
  fillSignIn,
  makePublic,
  nav,
  passwords,
  resetDatabase,
  signIn,
  withDatabase,
} from "./helpers"
import { linkIn, test } from "./mail"

const PRIVATE = "Your reading log is private. Only you can see it."
const PUBLIC = "Your reading log is public at"

function count(table: "readers" | "works" | "readings" | "notes" | "sessions") {
  return withDatabase(async (sql) => {
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM ${sql(table)}`
    return count as number
  })
}

async function confirmDelete(page: Page, password: string) {
  await page.getByLabel("Confirm with your password").fill(password)
  await page.getByRole("button", { name: "Delete my account" }).click()
}

test.describe.configure({ mode: "serial" })
test.beforeAll(resetDatabase)

test("a reader makes their log public and private again", async ({
  page,
  request,
}) => {
  await signIn(page, "Ada")
  await page.goto("/account")
  const main = page.getByRole("main")
  await expect(main).toContainText(PRIVATE)
  expect((await request.get("/readers/ada")).status()).toBe(404)

  await page.getByRole("button", { name: "Make it public" }).click()
  await expect(main).toContainText(PUBLIC)
  await expect(main).not.toContainText(PRIVATE)
  await expect(
    main.getByRole("link", { name: "https://reading.natwelch.com/readers/ada" })
  ).toHaveAttribute("href", "/readers/ada")
  expect((await request.get("/readers/ada")).status()).toBe(200)
  await page.goto("/readers/ada")
  await expect(main).not.toContainText("Only you can see this.")

  await page.goto("/account")
  await page.getByRole("button", { name: "Make it private" }).click()
  await expect(main).toContainText(PRIVATE)
  expect((await request.get("/readers/ada")).status()).toBe(404)
  await page.goto("/readers/ada")
  await expect(main).toContainText("Only you can see this.")
})

test("the switch takes only its two values", async ({ page, request }) => {
  await signIn(page, "Ada")
  await page.goto("/account")
  await page
    .locator("input[name='public']")
    .evaluate((input: HTMLInputElement) => (input.value = "yes"))
  await page.getByRole("button", { name: "Make it public" }).click()
  await page.goto("/account")
  await expect(page.getByRole("main")).toContainText(PRIVATE)
  expect((await request.get("/readers/ada")).status()).toBe(404)
})

test("deleting an account needs the password", async ({ page }) => {
  await signIn(page, "Ada")
  await addWork(page, { title: "Piranesi", author: "Susanna Clarke" })
  await page.goto("/account")
  await confirmDelete(page, "not the password")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Your current password is wrong."
  )
  await expect(page.getByText("Signed in as Ada.")).toBeVisible()
  expect(await count("readers")).toBe(2)
  expect(await count("works")).toBe(1)
})

test("a reader deletes their account and everything in it", async ({
  page,
  browser,
  request,
}) => {
  await makePublic("Grace")
  const elsewhere = await browser.newContext()
  const other = await elsewhere.newPage()
  await signIn(other, "Grace")
  await signIn(page, "Grace")
  const work = await addWork(page, {
    title: "Kindred",
    author: "Octavia E. Butler",
    finished: "2024-03-02",
  })
  await page.getByText("Add a note", { exact: true }).click()
  await page.getByLabel("New note").fill("Dana deserved better.")
  await page.getByRole("button", { name: "Save note" }).click()
  await expect(page.getByRole("article")).toContainText("Dana")
  expect((await request.get("/readers/grace")).status()).toBe(200)
  expect(await count("notes")).toBe(1)

  await page.goto("/account")
  await confirmDelete(page, passwords.Grace)
  await expect(page).toHaveURL(/\/$/)
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()

  for (const path of ["/readers/grace", work]) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
  // Ada and her one work are all that is left.
  expect(await count("readers")).toBe(1)
  expect(await count("works")).toBe(1)
  expect(await count("readings")).toBe(1)
  expect(await count("notes")).toBe(0)

  await other.goto("/account")
  await expect(other).toHaveURL(/\/login\?next=%2Faccount$/)
  await fillSignIn(other, "Grace", passwords.Grace)
  await expect(other.getByRole("main").getByRole("alert")).toHaveText(
    "That name and password do not match."
  )
  await elsewhere.close()
})

test("a deleted reader's name is free to sign up with again", async ({
  page,
  mail,
}) => {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": "203.0.113.21" })
  await page.goto("/signup")
  await page.getByLabel("Name", { exact: true }).fill("Grace")
  // Her address went with her account, so it is free as well.
  await page.getByLabel("Email", { exact: true }).fill("grace@example.com")
  await page.getByLabel("Password", { exact: true }).fill("another password")
  await page
    .getByLabel("Password again", { exact: true })
    .fill("another password")
  await page.getByRole("button", { name: "Sign up" }).click()
  await expect(page).toHaveURL(/\/signup\/sent$/)
  const message = await mail.next("grace@example.com")
  await page.goto(linkIn(message.text))
  await page.getByRole("button", { name: "Confirm my email" }).click()
  await expect(page).toHaveURL(/\/readers\/grace$/)
  await expect(page.getByRole("main")).toContainText("Nothing here yet.")
})
