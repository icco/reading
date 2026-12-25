import Link from "next/link"
import type { ReactNode } from "react"

import { type Kind, KIND_PLURALS, KINDS } from "@/lib/kinds"
import type { Reader } from "@/lib/readers"

interface Filter {
  reader?: string
  kind?: Kind
}

function hrefFor({ reader, kind }: Filter): string {
  const params = new URLSearchParams()
  if (reader) params.set("reader", reader)
  if (kind) params.set("kind", kind)
  const query = params.toString()
  return query ? `/?${query}` : "/"
}

function FilterLink({
  filter,
  current,
  children,
}: {
  filter: Filter
  current: boolean
  children: ReactNode
}) {
  return (
    <li>
      <Link
        href={hrefFor(filter)}
        aria-current={current ? "true" : undefined}
        className={current ? "font-semibold underline" : undefined}
      >
        {children}
      </Link>
    </li>
  )
}

export function Filters({
  readers,
  reader,
  kind,
}: Filter & { readers: Reader[] }) {
  return (
    <div className="mt-6 flex flex-col gap-1 text-sm">
      <nav aria-label="Readers">
        <ul className="flex flex-wrap gap-x-4">
          <FilterLink filter={{ kind }} current={!reader}>
            Everyone
          </FilterLink>
          {readers.map(({ id, name }) => (
            <FilterLink
              key={id}
              filter={{ reader: name.toLowerCase(), kind }}
              current={reader === name.toLowerCase()}
            >
              {name}
            </FilterLink>
          ))}
        </ul>
      </nav>
      <nav aria-label="Kinds">
        <ul className="flex flex-wrap gap-x-4">
          <FilterLink filter={{ reader }} current={!kind}>
            Everything
          </FilterLink>
          {KINDS.map((option) => (
            <FilterLink
              key={option}
              filter={{ reader, kind: option }}
              current={kind === option}
            >
              {KIND_PLURALS[option]}
            </FilterLink>
          ))}
        </ul>
      </nav>
    </div>
  )
}
