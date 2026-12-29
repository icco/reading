import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { addReader, addUnconfirmedReader, resetDb, testDb } from "./db/testing"
import { checkLogin, forgiveLogin } from "./login"
import { hashPassword } from "./password"

const db = testDb()
const right = "correct horse battery"
const email = "ada@example.com"
let hash: string
let ada: { id: number; name: string }
let clients = 0
let client: string

beforeAll(async () => {
  hash = await hashPassword(right)
})
beforeEach(async () => {
  await resetDb(db)
  // The counts outlive a test and ids start over, so each has its own client.
  client = `client-${clients++}`
  ada = await addReader(db, "Ada", hash)
})
afterAll(() => db.$client.end())

function byEmail(password: string, typed = email) {
  return checkLogin(db, { client, by: "email", typed, password })
}

function byName(password: string, typed = "Ada") {
  return checkLogin(db, { client, by: "name", typed, password })
}

describe("checking a login", () => {
  it("finds the reader by what the form asks for", async () => {
    const found = { reader: { id: ada.id, name: "Ada" } }
    expect(await byEmail(right)).toMatchObject(found)
    expect(await byName(right)).toMatchObject(found)
    expect(await byEmail(right, "Ada")).toEqual({ refused: "mismatch" })
    expect(await byName(right, email)).toEqual({ refused: "mismatch" })
  })

  it("is limited after five failures, and a success clears them", async () => {
    for (let n = 0; n < 4; n++) await byEmail("wrong")
    expect(await byEmail(right)).toHaveProperty("reader")
    for (let n = 0; n < 5; n++) {
      expect(await byEmail("wrong")).toEqual({ refused: "mismatch" })
    }
    expect(await byEmail(right)).toEqual({ refused: "limited" })
  })

  it("gives no fresh guesses at the other form, and does not say so", async () => {
    for (let n = 0; n < 5; n++) await byEmail("wrong")
    // Saying "limited" here would tell whose address was guessed at.
    expect(await byName(right)).toEqual({ refused: "mismatch" })
  })

  it("stops a client that tries many addresses, but not for its successes", async () => {
    for (let n = 0; n < 60; n++) {
      expect(await byEmail(right)).toHaveProperty("reader")
    }
    for (let n = 0; n < 50; n++) {
      expect(await byEmail("", `nobody-${n}@example.com`)).toEqual({
        refused: "mismatch",
      })
    }
    expect(await byEmail(right)).toEqual({ refused: "limited" })
  })

  it("starts over once the reader proved who they are by mail", async () => {
    for (let n = 0; n < 5; n++) await byEmail("wrong")
    for (let n = 0; n < 5; n++) await byName("wrong")
    forgiveLogin(client, ada, email)
    expect(await byEmail(right)).toHaveProperty("reader")
    expect(await byName(right)).toHaveProperty("reader")
  })

  it("lets a reader with no address in by name only", async () => {
    await addUnconfirmedReader(db, "Mary", hash)
    expect(await byEmail(right, "mary@example.com")).toEqual({
      refused: "mismatch",
    })
    expect(await byName(right, "Mary")).toHaveProperty("reader")
  })
})
