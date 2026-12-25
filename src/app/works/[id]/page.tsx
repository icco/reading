import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { cache } from "react"

import { ActionForm } from "@/components/ActionForm"
import { DateFields } from "@/components/DateFields"
import { KindBadge } from "@/components/KindBadge"
import { ReadingItem } from "@/components/ReadingItem"
import { SubmitButton } from "@/components/SubmitButton"
import { WorkFacts } from "@/components/WorkFacts"
import { currentReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { listNotes, type Note } from "@/lib/notes"
import { parseId } from "@/lib/validation"
import { getWork } from "@/lib/works"

import { addReading } from "../actions"

interface Props {
  params: Promise<{ id: string }>
}

const loadWork = cache(async (id: string) => {
  const workId = parseId(id)
  return workId === null ? null : getWork(getDb(), workId)
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const work = await loadWork((await params).id)
  if (!work) return {}
  return {
    title: work.title,
    alternates: { canonical: `/works/${work.id}` },
  }
}

export default async function WorkPage({ params }: Props) {
  const work = await loadWork((await params).id)
  if (!work) notFound()
  const reader = await currentReader()
  const notes = reader ? await listNotes(getDb(), reader, work.id) : null
  const notesFor = (readingId: number): Note[] | null =>
    notes && notes.filter((note) => note.readingId === readingId)
  return (
    <>
      <h1>{work.title}</h1>
      <p className="mt-2 flex flex-wrap items-baseline gap-3">
        {work.creators && <span>{work.creators}</span>}
        <KindBadge kind={work.kind} />
      </p>
      <WorkFacts work={work} />
      {reader && (
        <p className="mt-4 text-sm">
          <Link href={`/works/${work.id}/edit`}>Edit details</Link>
        </p>
      )}
      <section aria-labelledby="readings" className="mt-10">
        <h2 id="readings" className="border-b border-base-300 pb-1 text-xl">
          Readings
        </h2>
        <ul>
          {work.readings.map((reading) => (
            <ReadingItem
              key={reading.id}
              reading={reading}
              notes={notesFor(reading.id)}
              own={reader?.id === reading.readerId}
              only={work.readings.length === 1}
            />
          ))}
        </ul>
      </section>
      {reader && (
        <section aria-labelledby="log-a-reading" className="mt-10">
          <h2
            id="log-a-reading"
            className="border-b border-base-300 pb-1 text-xl"
          >
            Log a reading
          </h2>
          <ActionForm action={addReading} className="mt-4 flex flex-col gap-4">
            <input type="hidden" name="workId" value={work.id} />
            <DateFields />
            <div>
              <SubmitButton>Log my reading</SubmitButton>
            </div>
          </ActionForm>
        </section>
      )}
    </>
  )
}
