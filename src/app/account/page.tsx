import type { Metadata } from "next"
import Link from "next/link"

import { ActionForm } from "@/components/ActionForm"
import { ApiKeyForm } from "@/components/ApiKeyForm"
import { SubmitButton } from "@/components/SubmitButton"
import { type ApiKey, listApiKeys } from "@/lib/api-keys"
import { requireReader } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { formatMoment } from "@/lib/format"
import { MIN_PASSWORD_LENGTH } from "@/lib/password"
import { findReaderByName, findReaderEmail, readerPath } from "@/lib/readers"
import { site } from "@/lib/site"

import { signOut } from "../login/actions"
import {
  addApiKey,
  changeEmail,
  changePassword,
  deleteAccount,
  revokeApiKey,
  setVisibility,
} from "./actions"

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false },
}

function KeyRow({ item }: { item: ApiKey }) {
  const on = (moment: Date) => formatMoment(moment, site.timeZone)
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-base-200 py-3">
      <div className="min-w-0">
        <div className="font-medium break-words">{item.name}</div>
        <div className="text-sm opacity-70">
          {item.canWrite ? "Read and write" : "Read only"}. Created{" "}
          {on(item.createdAt)}.{" "}
          {item.lastUsedAt
            ? `Last used ${on(item.lastUsedAt)}.`
            : "Never used."}
        </div>
      </div>
      <form action={revokeApiKey}>
        <input type="hidden" name="keyId" value={item.id} />
        <SubmitButton className="btn btn-sm">
          Revoke<span className="sr-only"> {item.name}</span>
        </SubmitButton>
      </form>
    </li>
  )
}

export default async function AccountPage() {
  const reader = await requireReader("/account")
  const isPublic =
    (await findReaderByName(getDb(), reader.name))?.isPublic ?? false
  const email = await findReaderEmail(getDb(), reader.id)
  const keys = await listApiKeys(getDb(), reader.id)
  const path = readerPath(reader.name)
  return (
    <>
      <h1>Account</h1>
      <p className="mt-2">Signed in as {reader.name}.</p>
      <form action={signOut} className="mt-4">
        <SubmitButton className="btn">Sign out</SubmitButton>
      </form>
      <h2 className="mt-10 text-xl">Visibility</h2>
      <p className="mt-4">
        {isPublic ? (
          <>
            Your reading log is public at{" "}
            <Link href={path}>
              {site.url}
              {path}
            </Link>
            . Your notes stay private, except those you chose to show.
          </>
        ) : (
          "Your reading log is private. Only you can see it."
        )}
      </p>
      <form action={setVisibility} className="mt-4">
        <input type="hidden" name="public" value={String(!isPublic)} />
        <SubmitButton className="btn">
          {isPublic ? "Make it private" : "Make it public"}
        </SubmitButton>
      </form>
      <h2 className="mt-10 text-xl">Email</h2>
      <p className="mt-4">Your address is {email}. Only you can see it.</p>
      <ActionForm
        action={changeEmail}
        className="mt-4 flex max-w-sm flex-col gap-4"
      >
        {/* The hint sits outside the label, so the field is named by its label alone. */}
        <div className="flex flex-col gap-1">
          <label htmlFor="new-email" className="text-sm font-medium">
            New email
          </label>
          <input
            id="new-email"
            type="email"
            name="email"
            autoComplete="email"
            required
            maxLength={254}
            aria-describedby="new-email-hint"
            className="input w-full"
          />
          <p id="new-email-hint" className="text-sm opacity-70">
            We send a link to the new address. Your address changes when you
            confirm it.
          </p>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Your password</span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            className="input w-full"
          />
        </label>
        <SubmitButton>Change email</SubmitButton>
      </ActionForm>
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
      <p className="mt-4 text-sm">
        <Link href="/login/forgot">Forgot your password?</Link>
      </p>
      <section aria-labelledby="api-keys">
        <h2 id="api-keys" className="mt-10 text-xl">
          API keys
        </h2>
        <p className="mt-4 max-w-prose">
          A key lets a program use the{" "}
          <a href={`${site.repository}/blob/main/docs/api.md`}>API</a> as you.
          It can read your whole log, private notes included. Resetting a
          forgotten password revokes every key.
        </p>
        {keys.length === 0 ? (
          <p className="mt-4">You have no API keys.</p>
        ) : (
          <ul className="mt-4">
            {keys.map((item) => (
              <KeyRow key={item.id} item={item} />
            ))}
          </ul>
        )}
        <ApiKeyForm action={addApiKey} />
      </section>
      <h2 className="mt-10 text-xl">Delete account</h2>
      <p className="mt-4">
        This removes you and your whole reading log: every entry, reading and
        note. It cannot be undone.
      </p>
      <ActionForm
        action={deleteAccount}
        className="mt-4 flex max-w-sm flex-col gap-4"
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">
            Confirm with your password
          </span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            className="input w-full"
          />
        </label>
        <SubmitButton className="btn btn-error">Delete my account</SubmitButton>
      </ActionForm>
    </>
  )
}
