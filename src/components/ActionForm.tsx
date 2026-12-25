"use client"

import { type ReactNode, useActionState } from "react"

export interface FormState {
  error?: string
  message?: string
}

export type FormAction = (
  state: FormState,
  form: FormData
) => Promise<FormState>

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
  return (
    <form action={formAction} className={className}>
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
