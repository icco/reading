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
  const { workId } = await works.addWorkWithReading(
    getDb(),
    reader.id,
    work.value,
    dates.value
  )
  revalidatePath("/", "layout")
  redirect(`/works/${workId}`)
}

export async function updateWork(
  workId: number,
  _state: WorkFormState,
  form: FormData
): Promise<WorkFormState> {
  const reader = await requireReader()
  const work = parseWork(form)
  if (!work.ok) return { error: work.error, values: workValues(form) }
  const id = parseId(String(workId))
  const saved =
    id === null
      ? null
      : await works.editOwnWork(getDb(), reader.id, id, work.value)
  if (saved === null) return { error: GONE, values: workValues(form) }
  revalidatePath("/", "layout")
  redirect(`/works/${saved}`)
}

export async function addReading(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader()
  const dates = parseDates(form)
  if (!dates.ok) return { error: dates.error }
  const workId = parseId(form.get("workId"))
  const readingId =
    workId === null
      ? null
      : await works.addReading(getDb(), reader.id, workId, dates.value)
  if (readingId === null) return { error: GONE }
  revalidatePath("/", "layout")
  return {}
}

export async function updateReading(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader()
  const dates = parseDates(form)
  if (!dates.ok) return { error: dates.error }
  const readingId = parseId(form.get("readingId"))
  const updated =
    readingId !== null &&
    (await works.updateReading(getDb(), reader.id, readingId, dates.value))
  if (!updated) return { error: "That reading is not yours to change." }
  revalidatePath("/", "layout")
  return {}
}

export async function deleteReading(form: FormData): Promise<void> {
  const reader = await requireReader()
  const readingId = parseId(form.get("readingId"))
  const deleted =
    readingId === null
      ? null
      : await works.deleteReading(getDb(), reader.id, readingId)
  revalidatePath("/", "layout")
  if (!deleted || deleted.workDeleted) redirect(readerPath(reader.name))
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
  if (noteId === null) return { error: "That reading is not yours to add to." }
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
