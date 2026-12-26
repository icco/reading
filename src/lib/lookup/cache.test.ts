import { describe, expect, it } from "vitest"

import { TtlCache } from "./cache"

describe("TtlCache", () => {
  it("forgets an entry once its time is up", () => {
    const cache = new TtlCache<string>(600_000, 500)
    cache.set("dune", "found", 0)
    expect(cache.get("dune", 599_999)).toBe("found")
    expect(cache.get("dune", 600_000)).toBeUndefined()
  })

  it("drops the oldest entry when full", () => {
    const cache = new TtlCache<number>(600_000, 500)
    for (let i = 0; i <= 500; i++) cache.set(`q${i}`, i, 0)
    expect(cache.get("q0", 1)).toBeUndefined()
    expect(cache.get("q1", 1)).toBe(1)
    expect(cache.get("q500", 1)).toBe(500)
  })
})
