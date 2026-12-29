import { admit, answer, noEntry, readJson, refuse } from "@/lib/api"
import { getDb } from "@/lib/db/client"
import { changeEntry, deleteEntry, findOwnEntry } from "@/lib/entries"
import { parseEntryJson, parseId } from "@/lib/validation"
import { valuesOfEntry } from "@/lib/work-form"

type Context = RouteContext<"/api/v1/entries/[id]">

export async function GET(request: Request, { params }: Context) {
  const admitted = await admit(request, "read")
  if ("refused" in admitted) return admitted.refused
  const id = parseId((await params).id)
  const entry =
    id !== null && (await findOwnEntry(getDb(), admitted.reader.id, id))
  return entry ? answer(entry) : noEntry()
}

export async function PATCH(request: Request, { params }: Context) {
  const admitted = await admit(request, "write")
  if ("refused" in admitted) return admitted.refused
  const id = parseId((await params).id)
  if (id === null) return noEntry()
  const body = await readJson(request)
  const entry = await changeEntry(getDb(), admitted.reader.id, id, (stored) =>
    parseEntryJson(body, valuesOfEntry(stored))
  )
  if (!entry) return noEntry()
  return entry.ok ? answer(entry.value) : refuse(400, entry.error)
}

export async function DELETE(request: Request, { params }: Context) {
  const admitted = await admit(request, "write")
  if ("refused" in admitted) return admitted.refused
  const id = parseId((await params).id)
  const deleted =
    id !== null && (await deleteEntry(getDb(), admitted.reader.id, id))
  if (!deleted) return noEntry()
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "private, no-store" },
  })
}
