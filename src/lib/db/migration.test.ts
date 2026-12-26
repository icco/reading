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

// The schema as the first release left it, holding rows two readers share.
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
    sql`SELECT name, is_public FROM readers ORDER BY name`,
    sql`SELECT w.id, w.title, r.name AS reader FROM works w JOIN readers r ON r.id = w.reader_id ORDER BY w.id`,
    sql`SELECT g.id, g.work_id, r.name AS reader FROM readings g JOIN readers r ON r.id = g.reader_id ORDER BY g.id`,
    sql`SELECT reading_id, body FROM notes ORDER BY id`,
  ])
}

describe("moving a shared log to one log per reader", () => {
  it("makes every reader who was there public", async () => {
    const [readers] = await state()
    expect(readers.map((row) => [row.name, row.is_public])).toEqual([
      ["Ada", true],
      ["Edsger", true],
      ["Grace", true],
    ])
  })

  it("gives the work to whoever logged it first and each other reader a copy", async () => {
    const [, works] = await state()
    expect(works.map((row) => ({ ...row }))).toEqual([
      { id: 1, title: "The Dispossessed", reader: "Ada" },
      { id: 2, title: "Piranesi", reader: "Grace" },
      { id: 4, title: "Kindred", reader: "Ada" },
      { id: 5, title: "The Dispossessed", reader: "Grace" },
      { id: 6, title: "Kindred", reader: "Grace" },
      { id: 7, title: "The Dispossessed", reader: "Ada" },
      { id: 8, title: "The Dispossessed", reader: "Ada" },
    ])
    const [copy] = await sql`SELECT * FROM works WHERE id = 5`
    expect(copy).toMatchObject({
      creators: "Ursula K. Le Guin",
      isbn: "9780061054884",
    })
  })

  it("keeps each reading and its notes with its reader", async () => {
    const [, , readings, notes] = await state()
    expect(readings.map((row) => ({ ...row }))).toEqual([
      { id: 1, work_id: 1, reader: "Ada" },
      { id: 2, work_id: 5, reader: "Grace" },
      { id: 3, work_id: 7, reader: "Ada" },
      { id: 4, work_id: 2, reader: "Grace" },
      { id: 5, work_id: 6, reader: "Grace" },
      { id: 6, work_id: 4, reader: "Ada" },
      { id: 7, work_id: 8, reader: "Ada" },
    ])
    expect(notes.map((row) => ({ ...row }))).toEqual([
      { reading_id: 1, body: "Anarres" },
      { reading_id: 2, body: "Urras" },
      { reading_id: 3, body: "Again" },
    ])
  })

  it("splits a work read more than once into one work per reading", async () => {
    const [first, ...copies] = await sql`
      SELECT id, title, creators, url, isbn, venue, doi, fandom, word_count
      FROM works WHERE id IN (1, 7, 8) ORDER BY id`
    expect(copies).toHaveLength(2)
    for (const copy of copies) expect({ ...copy, id: 1 }).toEqual({ ...first })
    const dates = await sql`
      SELECT work_id, finished_on::text FROM readings
      WHERE work_id IN (1, 7, 8) ORDER BY work_id`
    expect(dates.map((row) => [row.work_id, row.finished_on])).toEqual([
      [1, "2025-06-01"],
      [7, "2026-01-05"],
      [8, "2026-08-09"],
    ])
  })

  it("drops a work that nobody read", async () => {
    const [, works] = await state()
    expect(works.map((row) => row.title)).not.toContain("Orphan")
    expect(works).toHaveLength(7)
  })

  it("gives a reader from before no address", async () => {
    const rows = await sql`SELECT name, email FROM readers ORDER BY name`
    expect(rows.map((row) => [row.name, row.email])).toEqual([
      ["Ada", null],
      ["Edsger", null],
      ["Grace", null],
    ])
  })

  it("leaves no helper or kind column behind", async () => {
    const columns = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'works' AND column_name IN ('copied_from', 'split_from', 'kind')`
    expect(columns).toHaveLength(0)
  })

  it("changes nothing when applied again", async () => {
    const before = await state()
    await migrate(drizzle({ client: sql }), { migrationsFolder: current })
    expect(await state()).toEqual(before)
  })
})
