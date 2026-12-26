import { describe, expect, it } from "vitest"

import { isValidName, NAME_RULE } from "./names"

describe("a reader's name", () => {
  it.each(["Ada", "ada-l", "a_1", "ab", "A".repeat(30), "--", "007"])(
    "can be %j",
    (name) => {
      expect(isValidName(name)).toBe(true)
    }
  )

  it.each([
    "",
    "a",
    "A".repeat(31),
    "Ada Lovelace",
    " ada",
    "ada ",
    "ada\n",
    "ada.l",
    "ada/l",
    "..",
    "%2e",
    "ada?",
    "ada#1",
    "Ad\u00e1",
    "\u0410da",
    "ada\u200b",
  ])("cannot be %j", (name) => {
    expect(isValidName(name)).toBe(false)
  })

  it("has a rule that can be shown to the reader", () => {
    expect(NAME_RULE).toBe(
      "Names are 2 to 30 letters, digits, hyphens or underscores."
    )
  })
})
