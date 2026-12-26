import postgres from "postgres"

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const name = (process.argv[2] ?? "").trim()
if (!name) {
  fail(
    "Usage: delete-reader <name>\nRemoves the reader with their entries and sessions."
  )
}
const url = process.env.DATABASE_URL
if (!url) fail("DATABASE_URL is not set.")

interface Removed {
  name: string
  entries: number
}

const sql = postgres(url, { max: 1, onnotice: () => {} })
try {
  const removed = await sql.begin(async (tx) => {
    const [reader] = await tx<{ id: number; name: string }[]>`
      SELECT id, name FROM readers WHERE lower(name) = lower(${name}) FOR UPDATE
    `
    if (!reader) return null
    const [counts] = await tx<Omit<Removed, "name">[]>`
      SELECT count(*)::int AS entries FROM entries WHERE reader_id = ${reader.id}
    `
    // The database removes what the reader owns, and their sessions, with them.
    await tx`DELETE FROM readers WHERE id = ${reader.id}`
    return { name: reader.name, ...counts } satisfies Removed
  })
  if (!removed) throw new Error(`No reader named ${name}.`)
  console.log(
    `Deleted ${removed.name}: ${removed.entries} ${removed.entries === 1 ? "entry" : "entries"}`
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await sql.end()
}
