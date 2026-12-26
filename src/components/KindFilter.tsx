import Link from "next/link"

import { type Kind, KIND_PLURALS, KINDS } from "@/lib/kinds"

function KindLink({
  href,
  current,
  children,
}: {
  href: string
  current: boolean
  children: string
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={current ? "true" : undefined}
        className={current ? "font-semibold underline" : undefined}
      >
        {children}
      </Link>
    </li>
  )
}

// base is the page the links narrow, without a query.
export function KindFilter({ base, kind }: { base: string; kind?: Kind }) {
  return (
    <nav aria-label="Kinds" className="mt-6 text-sm">
      <ul className="flex flex-wrap gap-x-4">
        <KindLink href={base} current={!kind}>
          Everything
        </KindLink>
        {KINDS.map((option) => (
          <KindLink
            key={option}
            href={`${base}?kind=${option}`}
            current={kind === option}
          >
            {KIND_PLURALS[option]}
          </KindLink>
        ))}
      </ul>
    </nav>
  )
}
