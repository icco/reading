import { expect, type Locator, type Page } from "@playwright/test"
import postgres from "postgres"

import { hashPassword } from "../src/lib/password"

export const passwords = {
  Ada: "correct horse battery",
  Grace: "staple staple staple",
} as const

export type ReaderName = keyof typeof passwords

export async function withDatabase<T>(
  run: (sql: postgres.Sql) => Promise<T>
): Promise<T> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("End-to-end tests need DATABASE_URL")
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    return await run(sql)
  } finally {
    await sql.end()
  }
}

// A reader who can sign in, with the confirmed address <name>@example.com.
// Written straight to the database, so it sends no mail.
export async function addReader(name: string, password: string): Promise<void> {
  const hash = await hashPassword(password)
  const email = `${name.toLowerCase()}@example.com`
  await withDatabase(
    (sql) => sql`
      INSERT INTO readers (name, password_hash, email)
      VALUES (${name}, ${hash}, ${email})`
  )
}

// Empties the database and creates the readers. Ids are not started over,
// because the mail limit per reader counts by id.
export async function resetDatabase(): Promise<void> {
  await withDatabase((sql) => sql`TRUNCATE readers CASCADE`)
  for (const [name, password] of Object.entries(passwords)) {
    await addReader(name, password)
  }
}

// A new reader's log is private. The switch itself is tested on the account page.
export async function makePublic(name: ReaderName): Promise<void> {
  await withDatabase(
    (sql) => sql`UPDATE readers SET is_public = true WHERE name = ${name}`
  )
}

export async function makePrivate(name: ReaderName): Promise<void> {
  await withDatabase(
    (sql) => sql`UPDATE readers SET is_public = false WHERE name = ${name}`
  )
}

// The header. Pages repeat some of its link names in their own text.
export function nav(page: Page) {
  return page.getByRole("banner")
}

// A test may have changed the address since the reader was created.
async function emailOf(name: string): Promise<string> {
  return withDatabase(async (sql) => {
    const [reader] = await sql`SELECT email FROM readers WHERE name = ${name}`
    return reader.email
  })
}

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

export async function signIn(
  page: Page,
  name: ReaderName,
  password: string = passwords[name]
) {
  await page.goto("/login")
  await fillSignIn(page, await emailOf(name), password)
  await expect(nav(page).getByRole("link", { name: "Account" })).toBeVisible()
}

export async function signOut(page: Page) {
  await page.goto("/account")
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(nav(page).getByRole("link", { name: "Sign in" })).toBeVisible()
}

export interface NewWork {
  title: string
  author?: string
  started?: string
  finished?: string
  notes?: string
}

export async function fillWork(page: Page, work: NewWork) {
  await page.getByLabel("Title").fill(work.title)
  if (work.author) await page.getByLabel("Author").fill(work.author)
  if (work.started) await page.getByLabel("Started").fill(work.started)
  if (work.finished) await page.getByLabel("Finished").fill(work.finished)
  if (work.notes) await page.getByLabel("Notes").fill(work.notes)
}

// The add page starts with a title; this skips to the full form.
export async function openAddForm(page: Page) {
  await page.goto("/add")
  await page.getByRole("button", { name: "Add details first" }).click()
  await expect(page.getByLabel("Title")).toBeVisible()
}

export function entries(page: Page) {
  return page.getByRole("main").locator("section > ul > li")
}

// Expands the newest entry with this title on the log the page is showing.
export async function openEntry(page: Page, title: string): Promise<Locator> {
  const entry = entries(page)
    .filter({ has: page.getByText(title, { exact: true }) })
    .first()
  await entry.getByText(title, { exact: true }).first().click()
  await expect(entry.locator("> details")).toHaveAttribute("open")
  return entry
}

// Adds an entry as the signed-in reader, which leads to their log.
export async function addWork(page: Page, work: NewWork): Promise<void> {
  await openAddForm(page)
  await fillWork(page, work)
  await page.getByRole("button", { name: "Add to the log" }).click()
  await expect(page).toHaveURL(/\/readers\/[^/]+$/)
}
