import { randomUUID } from "node:crypto"
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { drizzle } from "drizzle-orm/postgres-js"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import postgres from "postgres"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const baseUrl = process.env.DATABASE_URL
if (!baseUrl) throw new Error("Tests need DATABASE_URL")

// A database of its own, because the migrations name the public schema and
// keep their journal per database. The name is new each run, so this never
// touches a database that was already there.
const name = `reading_migration_${randomUUID().replaceAll("-", "")}`
const scratchUrl = new URL(baseUrl)
scratchUrl.pathname = `/${name}`
const current = path.join(process.cwd(), "drizzle")

const admin = postgres(baseUrl, { max: 1, onnotice: () => {} })
let sql: postgres.Sql
let created = false
let first = ""

// The schema as the first release left it, holding rows from before entries.
beforeAll(async () => {
  await admin.unsafe(`CREATE DATABASE ${name}`)
  created = true
  sql = postgres(scratchUrl.href, { max: 1, onnotice: () => {} })

  first = await mkdtemp(path.join(tmpdir(), "reading-migration-"))
  await mkdir(path.join(first, "meta"))
  await copyFile(
    path.join(current, "0000_init.sql"),
    path.join(first, "0000_init.sql")
  )
  const journal = JSON.parse(
    await readFile(path.join(current, "meta", "_journal.json"), "utf8")
  )
  journal.entries = journal.entries.slice(0, 1)
  await writeFile(
    path.join(first, "meta", "_journal.json"),
    JSON.stringify(journal)
  )
  await migrate(drizzle({ client: sql }), { migrationsFolder: first })

  await sql`INSERT INTO readers (name, password_hash) VALUES ('Ada', 'x'), ('Grace', 'x'), ('Edsger', 'x')`
  await sql`
    INSERT INTO works (kind, title, creators, isbn) VALUES
      ('book', 'The Dispossessed', 'Ursula K. Le Guin', '9780061054884'),
      ('book', 'Piranesi', 'Susanna Clarke', NULL),
      ('book', 'Orphan', '', NULL),
      ('book', 'Kindred', 'Octavia E. Butler', NULL)`
  // Readings 1 to 4 share a moment, so the lowest id decides. Reading 6 was
  // logged before reading 5, as after a restore that renumbered the rows.
  await sql`
    INSERT INTO readings (work_id, reader_id, finished_on, created_at) VALUES
      (1, 1, '2025-06-01', '2026-12-25 10:00+00'),
      (1, 2, '2025-07-01', '2026-12-25 10:00+00'),
      (1, 1, '2026-01-05', '2026-12-25 10:00+00'),
      (2, 2, NULL, '2026-12-25 10:00+00'),
      (4, 2, '2024-03-02', '2026-12-25 12:00+00'),
      (4, 1, '2023-07-09', '2026-12-25 09:00+00'),
      (1, 1, '2026-08-09', '2026-12-26 10:00+00')`
  await sql`INSERT INTO notes (reading_id, body) VALUES (1, 'Anarres'), (2, 'Urras'), (3, 'Again')`

  await migrate(drizzle({ client: sql }), { migrationsFolder: current })
})

afterAll(async () => {
  await sql?.end()
  if (created) await admin.unsafe(`DROP DATABASE ${name}`)
  await admin.end()
  if (first) await rm(first, { recursive: true })
})

function state() {
  return Promise.all([
    sql`SELECT name, is_public, email FROM readers ORDER BY name`,
    sql`SELECT * FROM entries`,
  ])
}

describe("moving from the first release to one table of entries", () => {
  it("keeps every reader who was there, public and with no address", async () => {
    const [readers] = await state()
    expect(readers.map((row) => [row.name, row.is_public, row.email])).toEqual([
      ["Ada", true, null],
      ["Edsger", true, null],
      ["Grace", true, null],
    ])
  })

  it("replaces the works, readings and notes with an empty table of entries", async () => {
    const [, entries] = await state()
    expect(entries).toEqual([])
    const old = await sql`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('works', 'readings', 'notes')`
    expect(old).toEqual([])
  })

  it("changes nothing when applied again", async () => {
    const before = await state()
    await migrate(drizzle({ client: sql }), { migrationsFolder: current })
    expect(await state()).toEqual(before)
  })
})
