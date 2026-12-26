"use server"

import { headers } from "next/headers"
import { redirect } from "next/navigation"

import type { FormState } from "@/components/ActionForm"
import { currentReader, startSession } from "@/lib/auth"
import { getDb } from "@/lib/db/client"
import { hashPassword } from "@/lib/password"
import { clientAddress, signUpLimiter } from "@/lib/rate-limit"
import { createReader, findReaderByName, readerPath } from "@/lib/readers"
import { parseSignUp } from "@/lib/validation"

const TAKEN = "That name is taken."

export async function signUp(
  _state: FormState,
  form: FormData
): Promise<FormState> {
  const current = await currentReader()
  if (current) redirect(readerPath(current.name))
  const parsed = parseSignUp(form)
  if (!parsed.ok) return { error: parsed.error }
  // Counted before the name lookup and the slow hash, and never forgiven.
  const address = clientAddress((await headers()).get("x-forwarded-for"))
  if (!signUpLimiter.attempt(address)) {
    return {
      error: "Too many sign-ups from this address. Try again in an hour.",
    }
  }
  const db = getDb()
  const { name, password } = parsed.value
  if (await findReaderByName(db, name)) return { error: TAKEN }
  // Two sign-ups for one name can both get this far; the database picks one.
  const reader = await createReader(db, name, await hashPassword(password))
  if (!reader) return { error: TAKEN }
  await startSession(reader.id)
  redirect(readerPath(reader.name))
}
