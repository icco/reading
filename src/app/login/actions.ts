"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { endSession, startSession } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { verifyPassword } from "@/lib/password"
import { clientAddress, loginLimiter } from "@/lib/rate-limit"
import { findReaderByName } from "@/lib/readers"
import { safeNext } from "@/lib/validation"

const MAX_NAME_LENGTH = 50
const MAX_PASSWORD_LENGTH = 1000

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
}

export async function signIn(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const name = text(form.get("name")).trim().slice(0, MAX_NAME_LENGTH)
  const password = text(form.get("password"))
  const address = clientAddress((await headers()).get("x-forwarded-for"))
  const key = `${address}|${name.toLowerCase()}`
  if (loginLimiter.isBlocked(key)) {
    return { error: "Too many attempts. Try again in a few minutes." }
  }
  const reader = await findReaderByName(getDb(), name)
  const matches =
    reader !== null &&
    password.length <= MAX_PASSWORD_LENGTH &&
    (await verifyPassword(password, reader.passwordHash))
  if (!reader || !matches) {
    loginLimiter.recordFailure(key)
    return { error: "That name and password do not match." }
  }
  loginLimiter.reset(key)
  await startSession(reader.id)
  redirect(safeNext(form.get("next")))
}

export async function signOut(): Promise<void> {
  await endSession()
  redirect("/")
}
