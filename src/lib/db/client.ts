import path from "node:path"

import { drizzle } from "drizzle-orm/postgres-js"
import { migrate as runMigrations } from "drizzle-orm/postgres-js/migrator"
import postgres from "postgres"

import * as schema from "./schema"

export function createDb(url: string) {
  const client = postgres(url, {
    max: 5,
    connect_timeout: 5,
    idle_timeout: 20,
    onnotice: () => {},
  })
  return drizzle({ client, schema })
}

export type Db = ReturnType<typeof createDb>

// Development reloads this module; one pool per process is enough.
const shared = globalThis as typeof globalThis & { readingDb?: Db }

export function getDb(): Db {
  if (!shared.readingDb) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error("DATABASE_URL is not set")
    shared.readingDb = createDb(url)
  }
  return shared.readingDb
}

export async function migrate(db: Db): Promise<void> {
  await runMigrations(db, {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  })
}
