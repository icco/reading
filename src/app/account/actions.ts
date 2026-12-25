"use server"

import type { FormState } from "@/components/ActionForm"
import { requireReader, sessionToken } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import {
  hashPassword,
  MIN_PASSWORD_LENGTH,
  verifyPassword,
} from "@/lib/password"
import { loginLimiter } from "@/lib/rate-limit"
import { findReaderByName, updatePassword } from "@/lib/readers"
import { deleteOtherSessions } from "@/lib/sessions"

const MAX_PASSWORD_LENGTH = 1000

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : ""
}

export async function changePassword(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const reader = await requireReader("/account")
  const current = text(form.get("current"))
  const next = text(form.get("password"))
  if (next.length < MIN_PASSWORD_LENGTH) {
    return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` }
  }
  if (next.length > MAX_PASSWORD_LENGTH) {
    return { error: `Use at most ${MAX_PASSWORD_LENGTH} characters.` }
  }
  const key = `password|${reader.id}`
  if (loginLimiter.isBlocked(key)) {
    return { error: "Too many attempts. Try again in a few minutes." }
  }
  const db = getDb()
  const stored = await findReaderByName(db, reader.name)
  const matches =
    stored !== null &&
    current.length <= MAX_PASSWORD_LENGTH &&
    (await verifyPassword(current, stored.passwordHash))
  if (!matches) {
    loginLimiter.recordFailure(key)
    return { error: "Your current password is wrong." }
  }
  loginLimiter.reset(key)
  await updatePassword(db, reader.id, await hashPassword(next))
  const token = await sessionToken()
  if (token) await deleteOtherSessions(db, reader.id, token)
  return { message: "Password changed." }
}
