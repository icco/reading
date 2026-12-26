import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { currentReader } from "@/lib/auth"
import { readerPath } from "@/lib/readers"
import { site } from "@/lib/site"

export const metadata: Metadata = { alternates: { canonical: "/" } }

export default async function Home() {
  const reader = await currentReader()
  if (reader) redirect(readerPath(reader.name))
  return (
    <>
      <h1>{site.name}</h1>
      <p className="mt-2">{site.description}</p>
      <p className="mt-2 opacity-80">
        Your log lists what you are reading now and what you finished, year by
        year, with notes only you can read. It is private until you choose to
        make it public.
      </p>
      <p className="mt-6 flex flex-wrap items-center gap-4">
        <Link href="/signup" className="btn btn-primary">
          Sign up
        </Link>
        <Link href="/login">Sign in</Link>
      </p>
    </>
  )
}
