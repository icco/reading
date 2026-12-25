import { type Db, getDb, migrate } from "./client"

export async function migrateOrExit(
  db?: Db,
  exit: (code: number) => void = process.exit
): Promise<void> {
  try {
    await migrate(db ?? getDb())
  } catch (error) {
    console.error("Could not apply database migrations:", error)
    exit(1)
  }
}
