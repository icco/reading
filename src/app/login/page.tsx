import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { currentReader } from "@/lib/auth"
import { safeNext } from "@/lib/validation"

import { signIn } from "./actions"

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    confirmed?: string | string[]
    reset?: string | string[]
  }>
}) {
  const params = await searchParams
  const next = safeNext(params.next)
  if (await currentReader()) redirect(next)
  return (
    <>
      <h1>Sign in</h1>
      {/* Where the link leaves whoever pressed its button. */}
      {params.confirmed === "1" && (
        <p role="status" className="mt-4">
          Your email is confirmed. Sign in to open your log.
        </p>
      )}
      {params.reset === "1" && (
        <p role="status" className="mt-4">
          Your password is changed. Sign in.
        </p>
      )}
      <ActionForm action={signIn} className="mt-6 flex max-w-sm flex-col gap-4">
        <input type="hidden" name="next" value={next} />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input
            type="email"
            name="email"
            autoComplete="username"
            required
            maxLength={254}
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
        <SubmitButton>Sign in</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm">
        <Link href="/login/forgot">Forgot your password?</Link>
      </p>
      <p className="mt-2 text-sm">
        No confirmation link, or an account without an email address?{" "}
        <Link href="/login/email">Confirm your email</Link>.
      </p>
      <p className="mt-2 text-sm">
        No account yet? <Link href="/signup">Sign up</Link>.
      </p>
    </>
  )
}
