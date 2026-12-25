"use client"

import { useActionState, useState } from "react"

import { KIND_LABELS, KINDS } from "@/lib/kinds"
import type { WorkFormAction, WorkValues } from "@/lib/work-form"

import { DateFields } from "./DateFields"
import { Field } from "./Field"
import { SubmitButton } from "./SubmitButton"

export function WorkForm({
  action,
  initial,
  submitLabel,
  withDates = false,
}: {
  action: WorkFormAction
  initial: WorkValues
  submitLabel: string
  withDates?: boolean
}) {
  const [state, formAction] = useActionState(action, {})
  // React resets the form after the action; these bring back what was typed.
  const values = state.values ?? initial
  const [kind, setKind] = useState(values.kind)
  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      <Field label="Kind">
        <select
          // React applies a select's defaultValue only when it mounts.
          key={values.kind}
          name="kind"
          defaultValue={values.kind}
          onChange={(event) => setKind(event.target.value)}
          className="select w-full"
        >
          {KINDS.map((option) => (
            <option key={option} value={option}>
              {KIND_LABELS[option]}
            </option>
          ))}
        </select>
      </Field>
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
      {kind === "book" && (
        <Field label="ISBN">
          <input
            name="isbn"
            maxLength={200}
            defaultValue={values.isbn}
            className="input w-full"
          />
        </Field>
      )}
      {kind === "paper" && (
        <>
          <Field label="Venue">
            <input
              name="venue"
              maxLength={200}
              defaultValue={values.venue}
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
        </>
      )}
      {kind === "fanfic" && (
        <>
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
        </>
      )}
      {withDates && (
        <DateFields
          startedOn={values.startedOn}
          finishedOn={values.finishedOn}
        />
      )}
      <p role="alert" className="text-sm text-error empty:hidden">
        {state.error}
      </p>
      <div>
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  )
}
