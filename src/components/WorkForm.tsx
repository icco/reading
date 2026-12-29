"use client"

import { useActionState } from "react"

import type { WorkFormAction, WorkValues } from "@/lib/work-form"

import { DateFields } from "./DateFields"
import { Field } from "./Field"
import { NotesField, NotesPublicField } from "./NotesField"
import { SubmitButton } from "./SubmitButton"

export function WorkForm({
  action,
  initial,
  submitLabel,
  entryId,
  summary,
}: {
  action: WorkFormAction
  initial: WorkValues
  submitLabel: string
  // The entry to change, when there already is one.
  entryId?: number
  // Folds every field but the notes away under this label.
  summary?: string
}) {
  const [state, formAction] = useActionState(action, {})
  // React resets the form after the action; these bring back what was typed.
  const values = state.values ?? initial
  const fields = (
    <>
      <Field label="Title">
        <input
          name="title"
          required
          maxLength={500}
          defaultValue={values.title}
          className="input w-full"
        />
      </Field>
      <Field label="Author">
        <input
          name="creators"
          maxLength={500}
          defaultValue={values.creators}
          className="input w-full"
        />
      </Field>
      <Field label="Link">
        <input
          type="url"
          name="url"
          maxLength={2000}
          placeholder="https://"
          defaultValue={values.url}
          className="input w-full"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ISBN">
          <input
            name="isbn"
            maxLength={200}
            defaultValue={values.isbn}
            className="input w-full"
          />
        </Field>
        <Field label="DOI">
          <input
            name="doi"
            maxLength={200}
            defaultValue={values.doi}
            className="input w-full"
          />
        </Field>
        <Field label="Venue">
          <input
            name="venue"
            maxLength={200}
            defaultValue={values.venue}
            className="input w-full"
          />
        </Field>
        <Field label="Fandom">
          <input
            name="fandom"
            maxLength={200}
            defaultValue={values.fandom}
            className="input w-full"
          />
        </Field>
        <Field label="Word count">
          <input
            name="wordCount"
            inputMode="numeric"
            defaultValue={values.wordCount}
            className="input w-full"
          />
        </Field>
      </div>
      <DateFields startedOn={values.startedOn} finishedOn={values.finishedOn} />
    </>
  )
  return (
    <form
      action={formAction}
      className={`flex flex-col gap-4 ${summary ? "" : "mt-6"}`}
    >
      {entryId !== undefined && (
        <input type="hidden" name="entryId" value={entryId} />
      )}
      {summary ? (
        <details>
          <summary className="cursor-pointer">{summary}</summary>
          <div className="mt-4 flex flex-col gap-4">{fields}</div>
        </details>
      ) : (
        fields
      )}
      <NotesField defaultValue={values.notes} />
      <NotesPublicField defaultChecked={values.notesPublic === "true"} />
      <p role="alert" className="text-sm text-error empty:hidden">
        {state.error}
      </p>
      <p role="status" className="text-sm text-success empty:hidden">
        {state.message}
      </p>
      <div>
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  )
}
