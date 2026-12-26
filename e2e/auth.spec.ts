import { expect, test } from "@playwright/test"

import { fillSignIn, nav, passwords, resetDatabase, signIn } from "./helpers"

const mismatch = "That name and password do not match."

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
  await fillSignIn(page, "Ada", "not the password")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await expect(nav(page).getByRole("link", { name: "Account" })).toHaveCount(0)
  await fillSignIn(page, "Ada", passwords.Ada)
  await expect(nav(page).getByRole("link", { name: "Account" })).toBeVisible()
})

test("a wrong password keeps the name and clears the password", async ({
  page,
}) => {
  await page.goto("/login")
  await fillSignIn(page, "Ada", "not the password")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await expect(page.getByLabel("Name")).toHaveValue("Ada")
  await expect(page.getByLabel("Password")).toHaveValue("")
})

test("an unknown reader gets the same refusal", async ({ page }) => {
  await page.goto("/login")
  await fillSignIn(page, "Mallory", passwords.Ada)
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
})

test("five failures lock a name out for a while", async ({ page }) => {
  const name = `Mallory ${Date.now()}`
  await page.goto("/login")
  for (let attempt = 0; attempt < 5; attempt++) {
    await fillSignIn(page, name, `wrong password ${attempt}`)
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(mismatch)
    await page.reload()
  }
  await fillSignIn(page, name, "wrong password again")
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Too many attempts. Try again in a few minutes."
  )
})

test("signing in returns to the page that asked", async ({ page }) => {
  await page.goto("/account")
  await fillSignIn(page, "ada", passwords.Ada)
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
    await fillSignIn(page, "Ada", passwords.Ada)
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
  await fillSignIn(other, "Grace", passwords.Grace)
  await expect(other.getByRole("main").getByRole("alert")).toHaveText(mismatch)
  await fillSignIn(other, "Grace", fresh)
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
