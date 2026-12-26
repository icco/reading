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
    await suggest("probe me", { sources: [async () => []] })
    for (let i = 0; i < 120; i++) admitLookup(`q${i}`, 7, 0)
    expect(admitLookup("probe me", 7, 1)).toBe("limited")
    expect(admitLookup("not cached", 7, 1)).toBe("limited")
  })

  it("does not count a cached query", async () => {
    await suggest("counted once", { sources: [async () => []] })
    for (let i = 0; i < 119; i++) admitLookup(`r${i}`, 8, 0)
    expect(admitLookup("counted once", 8, 0)).toBe("ok")
    expect(admitLookup("last one", 8, 0)).toBe("ok")
    expect(admitLookup("one more", 8, 0)).toBe("limited")
  })
})
