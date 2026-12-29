import { createHash, randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"

import { drizzle } from "drizzle-orm/postgres-js"
import { migrate } from "drizzle-orm/postgres-js/migrator"
import postgres from "postgres"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const baseUrl = process.env.DATABASE_URL
if (!baseUrl) throw new Error("Tests need DATABASE_URL")

const current = path.join(process.cwd(), "drizzle")

// Each migration with the time its row carries in a migrations table written
// before drizzle 1.0, which is finer than the time in the folder's name.
const history: [folder: string, createdAt: number][] = [
  ["20261225211032_init", 1798233032150],
  ["20261226084529_owners", 1798274729399],
  ["20261226112900_emails", 1798284540068],
  ["20261226140431_password_resets", 1798293871579],
  ["20261226180600_drop_kind", 1798308360701],
  ["20261226202246_one_reading", 1798316566559],
  ["20261226210022_entries", 1798318822179],
]

const admin = postgres(baseUrl, { max: 1, onnotice: () => {} })
const scratch: { name: string; sql: postgres.Sql }[] = []

// A database of its own, because the migrations name the public schema and
// keep their journal per database. The name is new each run, so this never
// touches a database that was already there.
async function scratchDb(): Promise<postgres.Sql> {
  const name = `reading_migration_${randomUUID().replaceAll("-", "")}`
  await admin.unsafe(`CREATE DATABASE ${name}`)
  const url = new URL(baseUrl!)
  url.pathname = `/${name}`
  const sql = postgres(url.href, { max: 1, onnotice: () => {} })
  scratch.push({ name, sql })
  return sql
}

// The database as a release before drizzle 1.0 left it after these migrations.
async function applyAsBefore(sql: postgres.Sql, applied: typeof history) {
  await sql`CREATE SCHEMA drizzle`
  await sql`
    CREATE TABLE drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )`
  for (const [folder, createdAt] of applied) {
    const text = await readFile(
      path.join(current, folder, "migration.sql"),
      "utf8"
    )
    for (const statement of text.split("--> statement-breakpoint")) {
      await sql.unsafe(statement)
    }
    await sql`
      INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
      VALUES (${createHash("sha256").update(text).digest("hex")}, ${createdAt})`
  }
}

afterAll(async () => {
  for (const { name, sql } of scratch) {
    await sql.end()
    await admin.unsafe(`DROP DATABASE ${name}`)
  }
  await admin.end()
})

describe("moving from the first release to one table of entries", () => {
  let sql: postgres.Sql

  // The schema as the first release left it, holding rows from before entries.
  beforeAll(async () => {
    sql = await scratchDb()
    await applyAsBefore(sql, history.slice(0, 1))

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

  function state() {
    return Promise.all([
      sql`SELECT name, is_public, email FROM readers ORDER BY name`,
      sql`SELECT * FROM entries`,
    ])
  }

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

describe("moving a fully migrated database to drizzle 1.0", () => {
  let sql: postgres.Sql

  beforeAll(async () => {
    sql = await scratchDb()
    await applyAsBefore(sql, history)
    await sql`INSERT INTO readers (name, password_hash) VALUES ('Ada', 'x')`
    await sql`INSERT INTO entries (reader_id, title, notes) VALUES (1, 'Piranesi', 'The House')`
    await migrate(drizzle({ client: sql }), { migrationsFolder: current })
  })

  function state() {
    return Promise.all([
      sql`SELECT name FROM drizzle.__drizzle_migrations ORDER BY id`,
      sql`SELECT reader_id, title, notes, notes_public FROM entries`,
    ])
  }

  it("names every migration as applied and runs none of them again", async () => {
    const [applied, entries] = await state()
    const names = applied.map((row) => row.name)
    expect(names.slice(0, history.length)).toEqual(
      history.map(([folder]) => folder)
    )
    expect(new Set(names).size).toBe(names.length)
    expect(entries).toEqual([
      {
        reader_id: 1,
        title: "Piranesi",
        notes: "The House",
        notes_public: false,
      },
    ])
  })

  it("changes nothing when applied again", async () => {
    const before = await state()
    await migrate(drizzle({ client: sql }), { migrationsFolder: current })
    expect(await state()).toEqual(before)
  })
})
