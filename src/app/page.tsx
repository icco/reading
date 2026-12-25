import type { Metadata } from "next"

import { Filters } from "@/components/Filters"
import { LogList } from "@/components/LogList"
import { getDb } from "@/lib/db/client"
import { parseKind } from "@/lib/kinds"
import { listReaders } from "@/lib/readers"
import { site } from "@/lib/site"
import { listLog } from "@/lib/works"

export const metadata: Metadata = { alternates: { canonical: "/" } }

const MAX_NAME_LENGTH = 50

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const kind = parseKind(params.kind) ?? undefined
  const reader =
    typeof params.reader === "string" && params.reader
      ? params.reader.slice(0, MAX_NAME_LENGTH).toLowerCase()
      : undefined
  const db = getDb()
  const [readers, rows] = await Promise.all([
    listReaders(db),
    listLog(db, { reader, kind }),
  ])
  return (
    <>
      <h1>Reading log</h1>
      <p className="mt-2 opacity-80">{site.description}</p>
      <Filters readers={readers} reader={reader} kind={kind} />
      <LogList rows={rows} />
    </>
  )
}
