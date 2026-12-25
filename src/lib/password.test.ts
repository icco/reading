import { describe, expect, it } from "vitest"

import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "./password"

const password = "correct horse battery"

describe("passwords", () => {
  it("need twelve characters", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12)
  })

  it("are hashed with Argon2id and its parameters", async () => {
    expect(await hashPassword(password)).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/
    )
  })

  it("get a new salt for every hash", async () => {
    expect(await hashPassword(password)).not.toBe(await hashPassword(password))
  })

  it("verify against their own hash", async () => {
    expect(await verifyPassword(password, await hashPassword(password))).toBe(
      true
    )
  })

  it("do not verify against another password's hash", async () => {
    const stored = await hashPassword(password)
    expect(await verifyPassword("correct horse batterz", stored)).toBe(false)
    expect(await verifyPassword("", stored)).toBe(false)
  })

  it("do not verify against a shortened hash", async () => {
    const stored = await hashPassword(password)
    expect(await verifyPassword(password, stored.slice(0, -5))).toBe(false)
  })

  it.each([
    "",
    "nope",
    "unset",
    "$argon2id$v=19$m=19456,t=2,p=1$abc",
    "$argon2id$v=19$m=0,t=0,p=0$AAAAAAAAAAAAAAAAAAAAAA$AAAA",
    "$scrypt$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAA",
  ])("do not verify against the malformed hash %j", async (stored) => {
    expect(await verifyPassword(password, stored)).toBe(false)
  })
})
