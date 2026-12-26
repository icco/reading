import type { Metadata } from "next"
import Link from "next/link"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { getDb } from "@/lib/db/client"
import { MIN_PASSWORD_LENGTH } from "@/lib/password"
import { findPasswordToken } from "@/lib/password-tokens"

import { choosePassword } from "./actions"

// The link is a secret until it is used, so it goes in no Referer header.
export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
  referrer: "no-referrer",
}

// Loading this page changes nothing, so a mail scanner that opens the link
// does not use it up. The button does the changing.
export default async function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { token } = await searchParams
  const reader =
    typeof token === "string" ? await findPasswordToken(getDb(), token) : null
  if (typeof token !== "string" || !reader) {
    return (
      <>
        <h1>This link no longer works</h1>
        <p className="mt-4">
          A link works once, for one hour.{" "}
          <Link href="/login/forgot">Ask for a new one</Link>.
        </p>
      </>
    )
  }
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="mt-4">
        This sets a new password for {reader.name}&apos;s reading log.
      </p>
      <ActionForm
        action={choosePassword}
        className="mt-6 flex max-w-sm flex-col gap-4"
      >
        <input type="hidden" name="token" value={token} />
        {/* The hint sits outside the label, so the field is named by its label alone. */}
        <div className="flex flex-col gap-1">
          <label htmlFor="password" className="text-sm font-medium">
            New password
          </label>
          <input
            id="password"
            type="password"
            name="password"
            autoComplete="new-password"
            required
            aria-describedby="password-hint"
            className="input w-full"
          />
          <p id="password-hint" className="text-sm opacity-70">
            At least {MIN_PASSWORD_LENGTH} characters.
          </p>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">New password again</span>
          <input
            type="password"
            name="repeat"
            autoComplete="new-password"
            required
            className="input w-full"
          />
        </label>
        <SubmitButton>Change password</SubmitButton>
      </ActionForm>
    </>
  )
}
