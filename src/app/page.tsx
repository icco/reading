import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { currentReader } from "@/lib/auth"
import { readerPath } from "@/lib/readers"
import { site } from "@/lib/site"

export const metadata: Metadata = { alternates: { canonical: "/" } }

const features = [
  {
    title: "Add in one line",
    body: "Type a title and press Enter, and it is logged as finished today. Pick a suggestion from Open Library or Crossref and it fills in what the catalog knows, such as the author and the ISBN or DOI.",
  },
  {
    title: "A list by year",
    body: "Your log shows what you are reading now, then what you finished, grouped by year with a count for each. Fanfic keeps its fandom and word count, papers their venue.",
  },
  {
    title: "Notes, private or shared",
    body: "Every entry takes notes in Markdown. Only you can read a note, unless you choose to show it on your public log.",
  },
  {
    title: "Private until you say so",
    body: "A new log is visible only to you. Make it public on the Account page and it gets an address of its own to share.",
  },
]

export default async function Home() {
  const reader = await currentReader()
  if (reader) redirect(readerPath(reader.name))
  return (
    <>
      <h1>{site.name}</h1>
      <p className="mt-2 text-lg">{site.description}</p>
      <p className="mt-6 flex flex-wrap items-center gap-4">
        <Link href="/signup" className="btn btn-primary">
          Sign up
        </Link>
        <Link href="/login">Sign in</Link>
      </p>
      <dl className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
        {features.map((feature) => (
          <div key={feature.title}>
            <dt className="font-medium">{feature.title}</dt>
            <dd className="mt-1 opacity-80">{feature.body}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-10 text-sm opacity-80">
        Signing up takes a name, an email address and a password. The code is on{" "}
        <a href={site.repository}>GitHub</a>.
      </p>
    </>
  )
}
