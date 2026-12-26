import { describe, expect, it } from "vitest"

import { admitLookup, isCrossSite } from "./admit"
import { suggest } from "./lookup"

describe("isCrossSite", () => {
  it("refuses requests another site started", () => {
    expect(isCrossSite(new Headers({ "sec-fetch-site": "cross-site" }))).toBe(
      true
    )
    expect(isCrossSite(new Headers({ "sec-fetch-site": "same-site" }))).toBe(
      true
    )
  })

  it("allows the page itself and clients that send no header", () => {
    expect(isCrossSite(new Headers({ "sec-fetch-site": "same-origin" }))).toBe(
      false
    )
    expect(isCrossSite(new Headers())).toBe(false)
  })
})

describe("admitLookup", () => {
  it("refuses a reader over the limit even for a cached query", async () => {
    await suggest("catalog", "probe me", { sources: [async () => []] })
    for (let i = 0; i < 120; i++) admitLookup("catalog", `q${i}`, 7, 0)
    expect(admitLookup("catalog", "probe me", 7, 1)).toBe("limited")
    expect(admitLookup("catalog", "not cached", 7, 1)).toBe("limited")
  })

  it("does not count a cached query", async () => {
    await suggest("catalog", "counted once", { sources: [async () => []] })
    for (let i = 0; i < 119; i++) admitLookup("catalog", `r${i}`, 8, 0)
    expect(admitLookup("catalog", "counted once", 8, 0)).toBe("ok")
    expect(admitLookup("catalog", "last one", 8, 0)).toBe("ok")
    expect(admitLookup("catalog", "one more", 8, 0)).toBe("limited")
  })

  it("stops paid fanfic searches site-wide after 150 a day", () => {
    const day = 86_400_000
    const results = Array.from({ length: 151 }, (_, i) =>
      admitLookup("fanfic", `fic ${i}`, 1000 + i, 10 * day)
    )
    expect(results.filter((result) => result === "ok")).toHaveLength(150)
    expect(results.at(-1)).toBe("no-fanfic")
    expect(admitLookup("catalog", "books still work", 2000, 10 * day)).toBe(
      "ok"
    )
    expect(admitLookup("fanfic", "next day", 2001, 11 * day)).toBe("ok")
  })
})
