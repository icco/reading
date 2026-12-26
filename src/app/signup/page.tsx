import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import type { ComponentProps } from "react"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { currentReader } from "@/lib/auth"
import { mailSettings } from "@/lib/mail"
import { NAME_RULE } from "@/lib/names"
import { MIN_PASSWORD_LENGTH } from "@/lib/password"
import { readerPath } from "@/lib/readers"

import { signUp } from "./actions"

export const metadata: Metadata = {
  title: "Sign up",
  robots: { index: false },
}

// The hint sits outside the label, so the field is named by its label alone.
function TextField({
  id,
  label,
  hint,
  ...input
}: { id: string; label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="input w-full"
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm opacity-70">
          {hint}
        </p>
      )}
    </div>
  )
}

export default async function SignUpPage() {
  const reader = await currentReader()
  if (reader) redirect(readerPath(reader.name))
  // Without mail no address can be confirmed, so nobody could sign in.
  if (!mailSettings()) {
    return (
      <>
        <h1>Sign up</h1>
        <p className="mt-4">Sign-up is closed for now.</p>
      </>
    )
  }
  return (
    <>
      <h1>Sign up</h1>
      <p className="mt-2 opacity-80">
        Your reading log starts private. You can make it public later.
      </p>
      <ActionForm action={signUp} className="mt-6 flex max-w-sm flex-col gap-4">
        <TextField
          id="name"
          name="name"
          label="Name"
          autoComplete="username"
          hint={`${NAME_RULE} Yours is shown on your log and in its address.`}
        />
        <TextField
          id="email"
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          maxLength={254}
          hint="We send one message to confirm it. Nobody else sees it."
        />
        <TextField
          id="password"
          name="password"
          type="password"
          label="Password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters. A forgotten password cannot be reset by email, so keep it somewhere safe.`}
        />
        <TextField
          id="repeat"
          name="repeat"
          type="password"
          label="Password again"
          autoComplete="new-password"
        />
        <SubmitButton>Sign up</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm">
        Already have an account? <Link href="/login">Sign in</Link>.
      </p>
    </>
  )
}
