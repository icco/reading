import Link from "next/link"
import type { ReactNode } from "react"

import { formatDay } from "@/lib/format"
import type { LogEntry } from "@/lib/works"
import { groupByYear } from "@/lib/years"

import { KindBadge } from "./KindBadge"

function LogSection({
  id,
  title,
  count,
  rows,
}: {
  id: string
  title: string
  count?: string
  rows: LogEntry[]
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
          <li
            key={row.readingId}
            className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-base-200 py-2"
          >
            <span className="min-w-0 flex-1 basis-64">
              <Link href={`/works/${row.workId}`}>{row.title}</Link>
              {row.creators && (
                <span className="ml-2 opacity-70">{row.creators}</span>
              )}
            </span>
            <span className="flex items-baseline gap-3 text-sm">
              <KindBadge kind={row.kind} />
              {row.finishedOn && (
                <time
                  dateTime={row.finishedOn}
                  className="w-14 text-right tabular-nums"
                >
                  {formatDay(row.finishedOn)}
                </time>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function LogList({
  rows,
  empty,
}: {
  rows: LogEntry[]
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
