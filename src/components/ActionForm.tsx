"use client"

import { type ReactNode, useActionState, useEffect, useRef } from "react"

export interface FormState {
  error?: string
  message?: string
}

export type FormAction = (
  state: FormState,
  form: FormData
) => Promise<FormState>

const NOT_RESTORED = ["password", "hidden", "checkbox", "radio", "file"]

function restore(form: HTMLFormElement, typed: FormData) {
  for (const field of form.elements) {
    const editable =
      field instanceof HTMLInputElement ||
      field instanceof HTMLTextAreaElement ||
      field instanceof HTMLSelectElement
    if (!editable || NOT_RESTORED.includes(field.type)) continue
    const value = typed.get(field.name)
    if (typeof value === "string") field.value = value
  }
}

export function ActionForm({
  action,
  children,
  className,
}: {
  action: FormAction
  children: ReactNode
  className?: string
}) {
  const [state, formAction] = useActionState(action, {})
  const form = useRef<HTMLFormElement>(null)
  const typed = useRef<FormData | null>(null)
  // React resets the form after the action, even one that returns an error.
  // This puts back what was typed, apart from passwords.
  useEffect(() => {
    if (state.error && form.current && typed.current) {
      restore(form.current, typed.current)
    }
  }, [state])
  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={(event) => {
        typed.current = new FormData(event.currentTarget)
      }}
      className={className}
    >
      {children}
      <p role="alert" className="text-sm text-error empty:hidden">
        {state.error}
      </p>
      <p role="status" className="text-sm text-success empty:hidden">
        {state.message}
      </p>
    </form>
  )
}
