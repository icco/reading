import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { WorkForm } from "@/components/WorkForm"
import { currentReader, requireReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { parseId } from "@/lib/validation"
import { valuesOfWork } from "@/lib/work-form"
import { getVisibleWork } from "@/lib/works"

import { updateWork } from "../../actions"

export const metadata: Metadata = {
  title: "Edit details",
  robots: { index: false },
}

export default async function EditWorkPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const id = parseId((await params).id)
  const work =
    id === null
      ? null
      : await getVisibleWork(getDb(), await currentReader(), id)
  // A work the viewer may not see is not there, before any offer to sign in.
  if (!work) notFound()
  const reader = await requireReader(`/works/${work.id}/edit`)
  if (reader.id !== work.owner.id) notFound()
  return (
    <>
      <h1>Edit details</h1>
      <p className="mt-2 text-sm">
        <Link href={`/works/${work.id}`}>Back to {work.title}</Link>
      </p>
      <WorkForm
        action={updateWork.bind(null, work.id)}
        initial={valuesOfWork(work)}
        submitLabel="Save"
      />
    </>
  )
}
