import type { Metadata } from "next"

import { AddWork } from "@/components/AddWork"
import { requireReader } from "@/lib/auth"

import { addEntry } from "../readers/[name]/actions"

export const metadata: Metadata = {
  title: "Add",
  robots: { index: false },
}

export default async function AddPage() {
  await requireReader("/add")
  return (
    <>
      <h1>Add something you read</h1>
      <AddWork action={addEntry} />
    </>
  )
}
