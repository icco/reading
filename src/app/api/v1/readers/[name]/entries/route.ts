import { admit, answer, refuse } from "@/lib/api"
import { getDb } from "@/lib/db/client"
import { listEntries } from "@/lib/entries"
import { getReaderPage } from "@/lib/readers"

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/v1/readers/[name]/entries">
) {
  const admitted = await admit(request, "read")
  if ("refused" in admitted) return admitted.refused
  const db = getDb()
  // Unlike a page, a route handler gets the name already decoded.
  const { name } = await params
  const log = await getReaderPage(db, null, name)
  // A private log is refused exactly as a missing one is, also for its reader.
  if (!log) return refuse(404, "There is no such public log.")
  const entries = await listEntries(db, log.id)
  return answer({
    reader: { name: log.name },
    entries: entries.map(({ publicNotes, ...entry }) => ({
      ...entry,
      notes: publicNotes,
    })),
  })
}
