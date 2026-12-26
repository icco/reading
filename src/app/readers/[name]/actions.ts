"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requireReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import * as entries from "@/lib/entries"
import { readerPath } from "@/lib/readers"
import { parseEntry, parseId } from "@/lib/validation"
import { type WorkFormState, workValues } from "@/lib/work-form"

const GONE = "That entry no longer exists."

export async function addEntry(
  _state: WorkFormState,
  form: FormData
): Promise<WorkFormState> {
  const reader = await requireReader("/add")
  const entry = parseEntry(form)
  if (!entry.ok) return { error: entry.error, values: workValues(form) }
  await entries.addEntry(getDb(), reader.id, entry.value)
  revalidatePath("/", "layout")
  redirect(readerPath(reader.name))
}

export async function updateEntry(
  _state: WorkFormState,
  form: FormData
): Promise<WorkFormState> {
  const reader = await requireReader()
  const entry = parseEntry(form)
  if (!entry.ok) return { error: entry.error, values: workValues(form) }
  const id = parseId(form.get("entryId"))
  const updated =
    id !== null &&
    (await entries.updateEntry(getDb(), reader.id, id, entry.value))
  if (!updated) return { error: GONE, values: workValues(form) }
  revalidatePath("/", "layout")
  return { message: "Saved." }
}

export async function deleteEntry(form: FormData): Promise<void> {
  const reader = await requireReader()
  const id = parseId(form.get("entryId"))
  if (id !== null) await entries.deleteEntry(getDb(), reader.id, id)
  revalidatePath("/", "layout")
}
