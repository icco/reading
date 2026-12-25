import type { Metadata } from "next"

import { ActionForm } from "@/components/ActionForm"
import { SubmitButton } from "@/components/SubmitButton"
import { requireReader } from "@/lib/auth"
import { MIN_PASSWORD_LENGTH } from "@/lib/password"

import { signOut } from "../login/actions"
import { changePassword } from "./actions"

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false },
}

export default async function AccountPage() {
  const reader = await requireReader("/account")
  return (
    <>
      <h1>Account</h1>
      <p className="mt-2">Signed in as {reader.name}.</p>
      <form action={signOut} className="mt-4">
        <SubmitButton className="btn">Sign out</SubmitButton>
      </form>
      <h2 className="mt-10 text-xl">Change password</h2>
      <ActionForm
        action={changePassword}
        className="mt-4 flex max-w-sm flex-col gap-4"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Current password</span>
          <input
            type="password"
            name="current"
            autoComplete="current-password"
            required
            className="input w-full"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">New password</span>
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            required
            className="input w-full"
          />
          <span className="text-sm opacity-70">
            At least {MIN_PASSWORD_LENGTH} characters.
          </span>
        </label>
        <SubmitButton>Change password</SubmitButton>
      </ActionForm>
    </>
  )
}
