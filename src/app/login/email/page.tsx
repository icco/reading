import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { currentReader } from "@/lib/auth"
import { readerPath } from "@/lib/readers"

import { sendLink } from "../actions"

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false },
}

// For a reader with no confirmed address, who cannot sign in without one.
export default async function EmailStepPage() {
  const reader = await currentReader()
  if (reader) redirect(readerPath(reader.name))
  return (
    <>
      <h1>Confirm your email to sign in</h1>
      <p className="mt-4 max-w-prose">
        Signing in takes a confirmed email address. If yours is not confirmed
        yet, enter your name, your password and your address, and we will send a
        link.
      </p>
      <ActionForm
        action={sendLink}
        className="mt-6 flex max-w-sm flex-col gap-4"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name</span>
          <input
            name="name"
            autoComplete="username"
            required
            maxLength={50}
            className="input w-full"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            className="input w-full"
          />
        </label>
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
        <SubmitButton>Send link</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm">
        Already confirmed? <Link href="/login">Sign in</Link>.
      </p>
    </>
  )
}
