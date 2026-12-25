import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"

import { getDb } from "./db/client"
import type { Reader } from "./readers"
import { createSession, deleteSession, readerForToken } from "./sessions"

export const SESSION_COOKIE = "reading_session"

export async function sessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null
}

export const currentReader = cache(async (): Promise<Reader | null> => {
  const token = await sessionToken()
  return token ? readerForToken(getDb(), token) : null
})

export async function requireReader(next?: string): Promise<Reader> {
  const reader = await currentReader()
  if (reader) return reader
  redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login")
}

export async function startSession(readerId: number): Promise<void> {
  const { token, expiresAt } = await createSession(getDb(), readerId)
  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  })
}

export async function endSession(): Promise<void> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) await deleteSession(getDb(), token)
  store.delete(SESSION_COOKIE)
}
