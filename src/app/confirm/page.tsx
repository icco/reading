import type { Metadata } from "next"
import Link from "next/link"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { getDb } from "@/lib/db/client"
import { findEmailToken } from "@/lib/email-tokens"

import { confirm } from "./actions"

// The link is a secret until it is used, so it goes in no Referer header.
export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false },
  referrer: "no-referrer",
}

// Loading this page confirms nothing, so a mail scanner that opens the link
// does not use it up. The button does the confirming.
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { token } = await searchParams
  const link =
    typeof token === "string" ? await findEmailToken(getDb(), token) : null
  if (typeof token !== "string" || !link) {
    return (
      <>
        <h1>This link no longer works</h1>
        <p className="mt-4">
          A link works once, for 24 hours. <Link href="/login">Sign in</Link> to
          get a new one.
        </p>
      </>
    )
  }
  return (
    <>
      <h1>Confirm your email</h1>
      <p className="mt-4">
        This confirms the address for {link.name}&apos;s reading log and signs
        you in.
      </p>
      <ActionForm
        action={confirm}
        className="mt-6 flex max-w-sm flex-col gap-4"
      >
        <input type="hidden" name="token" value={token} />
        <SubmitButton>Confirm my email</SubmitButton>
      </ActionForm>
    </>
  )
}
