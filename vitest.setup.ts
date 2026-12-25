import { migrate } from "./src/lib/db/client"
import { testDb } from "./src/lib/db/testing"

export default async function setup() {
  const db = testDb()
  try {
    await migrate(db)
  } finally {
    await db.$client.end()
  }
}
