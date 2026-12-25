import type { Metadata } from "next"

import { WorkForm } from "@/components/WorkForm"
import { requireReader } from "@/lib/auth"
import { emptyWork } from "@/lib/work-form"

import { addWork } from "../works/actions"

export const metadata: Metadata = {
  title: "Add",
  robots: { index: false },
}

export default async function AddPage() {
  await requireReader("/add")
  return (
    <>
      <h1>Add something you read</h1>
      <WorkForm
        action={addWork}
        initial={emptyWork()}
        submitLabel="Add to the log"
        withDates
      />
    </>
  )
}
