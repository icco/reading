import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { WorkForm } from "@/components/WorkForm"
import { requireReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { parseId } from "@/lib/validation"
import { valuesOfWork } from "@/lib/work-form"
import { getWork } from "@/lib/works"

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
  const work = id === null ? null : await getWork(getDb(), id)
  if (!work) notFound()
  await requireReader(`/works/${work.id}/edit`)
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
