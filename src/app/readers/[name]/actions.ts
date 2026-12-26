"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { requireReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import * as notes from "@/lib/notes"
import { readerPath } from "@/lib/readers"
import { parseDates, parseId, parseNote, parseWork } from "@/lib/validation"
import { type WorkFormState, workValues } from "@/lib/work-form"
import * as works from "@/lib/works"

const GONE = "That entry no longer exists."

export async function addWork(
  _state: WorkFormState,
  form: FormData
): Promise<WorkFormState> {
  const reader = await requireReader("/add")
  const work = parseWork(form)
  if (!work.ok) return { error: work.error, values: workValues(form) }
  const dates = parseDates(form)
  if (!dates.ok) return { error: dates.error, values: workValues(form) }
  await works.addWorkWithReading(getDb(), reader.id, work.value, dates.value)
  revalidatePath("/", "layout")
  redirect(readerPath(reader.name))
}

export async function updateEntry(
  _state: WorkFormState,
  form: FormData
): Promise<WorkFormState> {
  const reader = await requireReader()
  const work = parseWork(form)
  if (!work.ok) return { error: work.error, values: workValues(form) }
  const dates = parseDates(form)
  if (!dates.ok) return { error: dates.error, values: workValues(form) }
  const workId = parseId(form.get("workId"))
  const updated =
    workId !== null &&
    (await works.updateEntry(
      getDb(),
      reader.id,
      workId,
      work.value,
      dates.value
    ))
  if (!updated) return { error: GONE, values: workValues(form) }
  revalidatePath("/", "layout")
  return { message: "Saved." }
}

export async function deleteEntry(form: FormData): Promise<void> {
  const reader = await requireReader()
  const workId = parseId(form.get("workId"))
  if (workId !== null) await works.deleteEntry(getDb(), reader.id, workId)
  revalidatePath("/", "layout")
}

export async function addNote(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader()
  const body = parseNote(form)
  if (!body.ok) return { error: body.error }
  const readingId = parseId(form.get("readingId"))
  const noteId =
    readingId === null
      ? null
      : await notes.addNote(getDb(), reader.id, readingId, body.value)
  if (noteId === null) return { error: GONE }
  revalidatePath("/", "layout")
  return {}
}

export async function updateNote(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader()
  const body = parseNote(form)
  if (!body.ok) return { error: body.error }
  const noteId = parseId(form.get("noteId"))
  const updated =
    noteId !== null &&
    (await notes.updateNote(getDb(), reader.id, noteId, body.value))
  if (!updated) return { error: "That note is not yours to change." }
  revalidatePath("/", "layout")
  return {}
}

export async function deleteNote(form: FormData): Promise<void> {
  const reader = await requireReader()
  const noteId = parseId(form.get("noteId"))
  if (noteId !== null) await notes.deleteNote(getDb(), reader.id, noteId)
  revalidatePath("/", "layout")
}
