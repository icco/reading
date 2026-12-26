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

// Reached from sign-in when the password was right and the account has no
// confirmed address. The page itself gives nothing away: the form checks the
// password again.
export default async function EmailStepPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string | string[] }>
}) {
  const reader = await currentReader()
  if (reader) redirect(readerPath(reader.name))
  const { name } = await searchParams
  return (
    <>
      <h1>Confirm your email to sign in</h1>
      <p className="mt-4 max-w-prose">
        Your account has no confirmed email address. Enter your password and
        your address, and we will send a link that signs you in.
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
            defaultValue={typeof name === "string" ? name.slice(0, 50) : ""}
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
