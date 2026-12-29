import { admit, answer, readJson, refuse } from "@/lib/api"
import { getDb } from "@/lib/db/client"
import { addEntry, listOwnEntries } from "@/lib/entries"
import { parseEntryJson } from "@/lib/validation"
import { emptyWork } from "@/lib/work-form"

export async function GET(request: Request) {
  const admitted = await admit(request, "read")
  if ("refused" in admitted) return admitted.refused
  return answer({
    entries: await listOwnEntries(getDb(), admitted.reader.id),
  })
}

export async function POST(request: Request) {
  const admitted = await admit(request, "write")
  if ("refused" in admitted) return admitted.refused
  const entry = parseEntryJson(await readJson(request), emptyWork())
  if (!entry.ok) return refuse(400, entry.error)
  const id = await addEntry(getDb(), admitted.reader.id, entry.value)
  return answer({ id, ...entry.value }, 201, {
    Location: `/api/v1/entries/${id}`,
  })
}
