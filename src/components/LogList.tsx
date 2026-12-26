import type { ReactNode } from "react"

import type { Entry as PublicEntry, OwnEntry } from "@/lib/entries"
import { groupByYear } from "@/lib/years"

import { Entry } from "./Entry"

type Rows = (PublicEntry | OwnEntry)[]

function LogSection({
  id,
  title,
  count,
  rows,
}: {
  id: string
  title: string
  count?: string
  rows: Rows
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
          <Entry key={row.id} entry={row} />
        ))}
      </ul>
    </section>
  )
}

export function LogList({
  rows,
  empty,
}: {
  rows: Rows
  // Shown after "Nothing here yet." when there are no rows.
  empty?: ReactNode
}) {
  if (rows.length === 0) {
    return <p className="mt-10">Nothing here yet.{empty && <> {empty}</>}</p>
  }
  const { current, years } = groupByYear(rows)
  return (
    <>
      {current.length > 0 && (
        <LogSection id="reading-now" title="Reading now" rows={current} />
      )}
      {years.map((group) => (
        <LogSection
          key={group.year}
          id={`year-${group.year}`}
          title={String(group.year)}
          count={`${group.rows.length} read`}
          rows={group.rows}
        />
      ))}
    </>
  )
}
