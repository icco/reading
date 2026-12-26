import { describe, expect, it } from "vitest"

import { parseEmailAddress } from "./email-address"

describe("parseEmailAddress", () => {
  it("takes an address as typed, without its padding", () => {
    expect(parseEmailAddress("  Ada@Example.com ")).toBe("Ada@Example.com")
  })

  it.each([
    "",
    "ada",
    "ada@",
    "@example.com",
    "ada@example",
    "a b@example.com",
    "ada@exa mple.com",
    "ada@@example.com",
    "ada@example.com, eve@example.com",
    "ada@example.com;eve@example.com",
    "ada@example.com\nBcc: eve@example.com",
    "ada@example.com\r\nBcc: eve@example.com",
    "ada@example.com\u0000",
    "<ada@example.com>",
    '"Ada" <ada@example.com>',
    `${"a".repeat(243)}@example.com`,
  ])("refuses %j", (value) => {
    expect(parseEmailAddress(value)).toBeNull()
  })

  it("refuses what is not text", () => {
    expect(parseEmailAddress(null)).toBeNull()
    expect(parseEmailAddress(undefined)).toBeNull()
    expect(parseEmailAddress(new File([], "a"))).toBeNull()
  })

  it("takes the longest address", () => {
    expect(parseEmailAddress(`${"a".repeat(242)}@example.com`)).toHaveLength(
      254
    )
  })
})
