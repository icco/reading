"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requireReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { parseDates, parseWork } from "@/lib/validation"
import { type WorkFormState, workValues } from "@/lib/work-form"
import { addWorkWithReading } from "@/lib/works"

export async function addWork(
  _state: WorkFormState,
  form: FormData
): Promise<WorkFormState> {
  const reader = await requireReader("/add")
  const work = parseWork(form)
  if (!work.ok) return { error: work.error, values: workValues(form) }
  const dates = parseDates(form)
  if (!dates.ok) return { error: dates.error, values: workValues(form) }
  const { workId } = await addWorkWithReading(
    getDb(),
    reader.id,
    work.value,
    dates.value
  )
  revalidatePath("/", "layout")
  redirect(`/works/${workId}`)
}
