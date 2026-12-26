import type { ReactNode } from "react"

import { doiUrl, hostOf } from "@/lib/format"
import type { WorkInput } from "@/lib/validation"

// Anyone can sign up and publish a log, so its links must not pass ranking on.
const UNTRUSTED = "nofollow ugc noopener noreferrer"

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 opacity-70">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

export function WorkFacts({ work }: { work: WorkInput }) {
  const { url, isbn, venue, doi, fandom, wordCount } = work
  if (!url && !isbn && !venue && !doi && !fandom && wordCount === null) {
    return null
  }
  return (
    <dl className="mt-4 flex flex-col gap-1 text-sm">
      {url && (
        <Fact term="Link">
          <a href={url} rel={UNTRUSTED}>
            {hostOf(url)}
          </a>
        </Fact>
      )}
      {isbn && <Fact term="ISBN">{isbn}</Fact>}
      {venue && <Fact term="Venue">{venue}</Fact>}
      {doi && (
        <Fact term="DOI">
          <a href={doiUrl(doi)} rel={UNTRUSTED}>
            {doi}
          </a>
        </Fact>
      )}
      {fandom && <Fact term="Fandom">{fandom}</Fact>}
      {wordCount !== null && (
        <Fact term="Length">{wordCount.toLocaleString("en-US")} words</Fact>
      )}
    </dl>
  )
}
