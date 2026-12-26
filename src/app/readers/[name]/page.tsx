import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { cache } from "react"

import { KindFilter } from "@/components/KindFilter"
import { LogList } from "@/components/LogList"
import { currentReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { parseKind } from "@/lib/kinds"
import { getReaderPage, readerPath } from "@/lib/readers"
import { listReadings } from "@/lib/works"

interface Props {
  params: Promise<{ name: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function decoded(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch (error) {
    // A percent sign that starts no escape names nobody.
    if (error instanceof URIError) return null
    throw error
  }
}

// One check for the metadata and the page: a log the viewer may not see is
// null here, and both treat that as a page that does not exist.
const loadReader = cache(async (segment: string) => {
  const name = decoded(segment)
  if (name === null) return null
  return getReaderPage(getDb(), await currentReader(), name)
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reader = await loadReader((await params).name)
  if (!reader) return {}
  return {
    title: `${reader.name}'s reading log`,
    robots: { index: false },
  }
}

export default async function ReaderPage({ params, searchParams }: Props) {
  const reader = await loadReader((await params).name)
  if (!reader) notFound()
  const kind = parseKind((await searchParams).kind) ?? undefined
  const rows = await listReadings(getDb(), reader.id, kind)
  return (
    <>
      <h1>{reader.name}&apos;s reading log</h1>
      {reader.own && !reader.isPublic && (
        <p className="mt-2 text-sm opacity-80">
          Only you can see this. Make it public on the{" "}
          <Link href="/account">Account page</Link>.
        </p>
      )}
      <KindFilter base={readerPath(reader.name)} kind={kind} />
      <LogList
        rows={rows}
        empty={reader.own && <Link href="/add">Add something you read.</Link>}
      />
    </>
  )
}
