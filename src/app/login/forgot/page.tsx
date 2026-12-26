import type { Metadata } from "next"
import Link from "next/link"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { mailSettings } from "@/lib/mail"

import { requestReset } from "./actions"

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false },
}

// Open to a signed-in reader too: one who no longer knows their password
// cannot change it on the Account page.
export default function ForgotPasswordPage() {
  if (!mailSettings()) {
    return (
      <>
        <h1>Forgot password</h1>
        <p className="mt-4">Password reset is not available for now.</p>
      </>
    )
  }
  return (
    <>
      <h1>Forgot password</h1>
      <p className="mt-4 max-w-prose">
        Enter the email address of your account, and we will send a link to
        choose a new password.
      </p>
      <ActionForm
        action={requestReset}
        className="mt-6 flex max-w-sm flex-col gap-4"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            maxLength={254}
            className="input w-full"
          />
        </label>
        <SubmitButton>Send reset link</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm">
        Back to <Link href="/login">Sign in</Link>.
      </p>
    </>
  )
}
