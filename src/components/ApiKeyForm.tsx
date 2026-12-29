"use client"

import { useActionState } from "react"

import type { ApiKeyFormState } from "@/app/account/actions"

import { Field } from "./Field"
import { SubmitButton } from "./SubmitButton"

export function ApiKeyForm({
  action,
}: {
  action: (state: ApiKeyFormState, form: FormData) => Promise<ApiKeyFormState>
}) {
  const [state, formAction] = useActionState(action, {})
  return (
    <form action={formAction} className="mt-6 flex max-w-sm flex-col gap-4">
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={50}
          autoComplete="off"
          placeholder="What will use it"
          defaultValue={state.name}
          className="input w-full"
        />
      </Field>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">What it can do</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="access"
            value="read"
            defaultChecked={state.access !== "write"}
            className="radio radio-sm"
          />
          Read only
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="access"
            value="write"
            defaultChecked={state.access === "write"}
            className="radio radio-sm"
          />
          Read and write
        </label>
      </fieldset>
      <Field label="Account password">
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          className="input w-full"
        />
      </Field>
      <SubmitButton>Create key</SubmitButton>
      <p role="alert" className="text-sm text-error empty:hidden">
        {state.error}
      </p>
      {state.key && (
        <div role="status">
          <Field
            label="Your new key"
            hint="Copy it now. It is not shown again."
          >
            <input
              readOnly
              value={state.key}
              onFocus={(event) => event.target.select()}
              className="input w-full font-mono"
            />
          </Field>
        </div>
      )}
    </form>
  )
}
