import type { ReactNode } from "react"

import type { Note } from "@/lib/notes"
import type { LogEntry } from "@/lib/works"
import { groupByYear } from "@/lib/years"

import { Entry } from "./Entry"

type NotesByReading = Map<number, Note[]>

function LogSection({
  id,
  title,
  count,
  rows,
  notes,
}: {
  id: string
  title: string
  count?: string
  rows: LogEntry[]
  notes: NotesByReading | null
}) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <div className="flex items-baseline justify-between border-b border-base-300 pb-1">
        <h2 id={id} className="text-xl">
          {title}
        </h2>
        {count && <span className="text-sm opacity-70">{count}</span>}
      </div>
      <ul>
        {rows.map((row) => (
          <Entry
            key={row.workId}
            entry={row}
            notes={notes && (notes.get(row.readingId) ?? [])}
          />
        ))}
      </ul>
    </section>
  )
}

export function LogList({
  rows,
  notes,
  empty,
}: {
  rows: LogEntry[]
  // null for everyone but the log's owner.
  notes: Note[] | null
  // Shown after "Nothing here yet." when there are no rows.
  empty?: ReactNode
}) {
  if (rows.length === 0) {
    return <p className="mt-10">Nothing here yet.{empty && <> {empty}</>}</p>
  }
  const { current, years } = groupByYear(rows)
  const byReading = notes && Map.groupBy(notes, (note) => note.readingId)
  return (
    <>
      {current.length > 0 && (
        <LogSection
          id="reading-now"
          title="Reading now"
          rows={current}
          notes={byReading}
        />
      )}
      {years.map((group) => (
        <LogSection
          key={group.year}
          id={`year-${group.year}`}
          title={String(group.year)}
          count={`${group.rows.length} read`}
          rows={group.rows}
          notes={byReading}
        />
      ))}
    </>
  )
}
