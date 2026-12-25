import { execFileSync } from "node:child_process"

import { expect, type Page } from "@playwright/test"
import postgres from "postgres"

export const passwords = {
  Ada: "correct horse battery",
  Grace: "staple staple staple",
} as const

export type ReaderName = keyof typeof passwords

// Empties the database and creates the readers with the command the image ships.
export async function resetDatabase(): Promise<void> {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("End-to-end tests need DATABASE_URL")
  const sql = postgres(url, { max: 1, onnotice: () => {} })
  try {
    await sql`TRUNCATE readers, works RESTART IDENTITY CASCADE`
  } finally {
    await sql.end()
  }
  for (const [name, password] of Object.entries(passwords)) {
    execFileSync(
      process.execPath,
      [".next/standalone/set-password.mjs", name],
      {
        input: `${password}\n`,
        stdio: ["pipe", "ignore", "inherit"],
      }
    )
  }
}

export async function fillSignIn(page: Page, name: string, password: string) {
  await page.getByLabel("Name").fill(name)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

export async function signIn(
  page: Page,
  name: ReaderName,
  password: string = passwords[name]
) {
  await page.goto("/login")
  await fillSignIn(page, name, password)
  await expect(page.getByRole("link", { name: "Account" })).toBeVisible()
}
