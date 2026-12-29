import { describe, expect, it } from "vitest"

import {
  allowMail,
  allowMailFor,
  allowMailTo,
  clientAddress,
  FailureLimiter,
  lookupLimiter,
  resetLimiter,
  signUpLimiter,
} from "./rate-limit"

const WINDOW = 900_000

function fail(limiter: FailureLimiter, key: string, times: number, at = 0) {
  for (let i = 0; i < times; i++) limiter.recordFailure(key, at)
}

describe("the failure limiter", () => {
  it("takes back one attempt that succeeded", () => {
    const limiter = new FailureLimiter(2, 1000)
    limiter.recordFailure("ada", 0)
    limiter.recordFailure("ada", 1)
    limiter.forgive("ada")
    expect(limiter.isBlocked("ada", 2)).toBe(false)
    limiter.recordFailure("ada", 2)
    expect(limiter.isBlocked("ada", 3)).toBe(true)
  })

  it("allows four failures", () => {
    const limiter = new FailureLimiter()
    expect(limiter.isBlocked("ada", 0)).toBe(false)
    fail(limiter, "ada", 4)
    expect(limiter.isBlocked("ada", 0)).toBe(false)
  })

  it("blocks on the fifth failure", () => {
    const limiter = new FailureLimiter()
    fail(limiter, "ada", 5)
    expect(limiter.isBlocked("ada", 0)).toBe(true)
  })

  it("unblocks fifteen minutes after the failures", () => {
    const limiter = new FailureLimiter()
    fail(limiter, "ada", 5)
    expect(limiter.isBlocked("ada", WINDOW - 1)).toBe(true)
    expect(limiter.isBlocked("ada", WINDOW)).toBe(false)
  })

  it("counts only failures inside the window", () => {
    const limiter = new FailureLimiter()
    fail(limiter, "ada", 4, 0)
    limiter.recordFailure("ada", WINDOW)
    expect(limiter.isBlocked("ada", WINDOW)).toBe(false)
  })

  it("keeps keys apart", () => {
    const limiter = new FailureLimiter()
    fail(limiter, "ada", 5)
    expect(limiter.isBlocked("grace", 0)).toBe(false)
  })

  it("forgets a key that is reset", () => {
    const limiter = new FailureLimiter()
    fail(limiter, "ada", 5)
    limiter.reset("ada")
    expect(limiter.isBlocked("ada", 0)).toBe(false)
  })

  it("forgets keys whose failures have expired", () => {
    const limiter = new FailureLimiter()
    for (let i = 0; i < 100; i++) limiter.recordFailure(`key-${i}`, 0)
    limiter.recordFailure("ada", WINDOW + 60_000)
    expect(limiter.size).toBe(1)
  })

  it("takes its limits from the constructor", () => {
    const limiter = new FailureLimiter(2, 1000)
    fail(limiter, "ada", 2)
    expect(limiter.isBlocked("ada", 999)).toBe(true)
    expect(limiter.isBlocked("ada", 1000)).toBe(false)
  })
})

describe("counting an attempt", () => {
  it("lets five attempts through and refuses the sixth", () => {
    const limiter = new FailureLimiter()
    const allowed = Array.from({ length: 8 }, () => limiter.attempt("ada", 0))
    expect(allowed).toEqual([true, true, true, true, true, false, false, false])
  })

  it("counts attempts that have not been answered yet", () => {
    const limiter = new FailureLimiter()
    for (let i = 0; i < 5; i++) limiter.attempt("ada", 0)
    expect(limiter.isBlocked("ada", 0)).toBe(true)
  })

  it("starts over once an attempt succeeds and the key is reset", () => {
    const limiter = new FailureLimiter()
    for (let i = 0; i < 4; i++) limiter.attempt("ada", 0)
    limiter.reset("ada")
    for (let i = 0; i < 5; i++) expect(limiter.attempt("ada", 0)).toBe(true)
    expect(limiter.attempt("ada", 0)).toBe(false)
  })

  it("lets attempts through again after the window", () => {
    const limiter = new FailureLimiter()
    for (let i = 0; i < 6; i++) limiter.attempt("ada", 0)
    expect(limiter.attempt("ada", WINDOW - 1)).toBe(false)
    expect(limiter.attempt("ada", WINDOW)).toBe(true)
  })
})

describe("the client address", () => {
  it("is the entry the nearest proxy added, the last one", () => {
    expect(clientAddress("203.0.113.7")).toBe("203.0.113.7")
    expect(clientAddress("198.51.100.1, 203.0.113.7")).toBe("203.0.113.7")
    expect(clientAddress(" made up ,  203.0.113.7  ")).toBe("203.0.113.7")
  })

  it("does not change with entries a client puts in front", () => {
    const real = clientAddress("203.0.113.7")
    for (let attempt = 0; attempt < 5; attempt++) {
      expect(clientAddress(`10.0.0.${attempt}, 203.0.113.7`)).toBe(real)
    }
  })

  it("skips empty entries", () => {
    expect(clientAddress("203.0.113.7, ")).toBe("203.0.113.7")
    expect(clientAddress("203.0.113.7,,")).toBe("203.0.113.7")
  })

  it("is unknown without the header", () => {
    expect(clientAddress(null)).toBe("unknown")
    expect(clientAddress("")).toBe("unknown")
    expect(clientAddress(" , ")).toBe("unknown")
  })

  it("is cut to a hundred characters", () => {
    expect(clientAddress("a".repeat(500))).toBe("a".repeat(100))
  })
})

describe("the sign-up limit", () => {
  const HOUR = 3_600_000

  it("lets five attempts an hour through for an address", () => {
    const allowed = Array.from({ length: 7 }, (_, i) =>
      signUpLimiter.attempt("203.0.113.7", i)
    )
    expect(allowed).toEqual([true, true, true, true, true, false, false])
    expect(signUpLimiter.attempt("203.0.113.7", HOUR - 1)).toBe(false)
    expect(signUpLimiter.attempt("203.0.113.7", HOUR + 5)).toBe(true)
  })

  it("counts each address on its own, apart from sign-in", () => {
    for (let i = 0; i < 5; i++) signUpLimiter.attempt("203.0.113.8", 0)
    expect(signUpLimiter.attempt("203.0.113.8", 0)).toBe(false)
    expect(signUpLimiter.attempt("203.0.113.9", 0)).toBe(true)
  })
})

describe("the lookup limit", () => {
  it("lets 120 lookups through in ten minutes for a reader", () => {
    const allowed = Array.from({ length: 121 }, () =>
      lookupLimiter.attempt("41", 0)
    )
    expect(allowed.filter(Boolean)).toHaveLength(120)
    expect(allowed.at(-1)).toBe(false)
    expect(lookupLimiter.attempt("41", 599_999)).toBe(false)
    expect(lookupLimiter.attempt("41", 600_000)).toBe(true)
    expect(lookupLimiter.attempt("42", 0)).toBe(true)
  })
})

// The limits are shared by the whole module, so each test has an hour of its own.
describe("the mail limits", () => {
  const HOUR = 3_600_000
  const DAY = 24 * HOUR

  it("refuse a fourth message to one address in an hour, whatever its case", () => {
    const at = DAY
    expect(allowMail("ada@example.com", 1, at)).toBe(true)
    expect(allowMail("Ada@Example.com", 2, at + 1)).toBe(true)
    expect(allowMail("ADA@EXAMPLE.COM", 3, at + 2)).toBe(true)
    expect(allowMail("ada@example.com", 4, at + 3)).toBe(false)
    expect(allowMail("ada@example.com", 4, at + HOUR - 1)).toBe(false)
    expect(allowMail("ada@example.com", 4, at + HOUR)).toBe(true)
  })

  it("refuse a fourth message for one reader in an hour", () => {
    const at = 2 * DAY
    expect(allowMail("one@example.com", 7, at)).toBe(true)
    expect(allowMail("two@example.com", 7, at)).toBe(true)
    expect(allowMail("three@example.com", 7, at)).toBe(true)
    expect(allowMail("four@example.com", 7, at)).toBe(false)
    expect(allowMail("four@example.com", 8, at)).toBe(true)
  })

  it("refuse the sixty-first message in an hour", () => {
    const at = 3 * DAY
    for (let i = 0; i < 60; i++) {
      expect(
        allowMail(`reader${i}@example.com`, 100 + i, at + i),
        String(i)
      ).toBe(true)
    }
    expect(allowMail("late@example.com", 500, at + 60)).toBe(false)
    expect(allowMail("late@example.com", 500, at + HOUR)).toBe(true)
  })

  it("count a refused message against nothing", () => {
    const at = 4 * DAY
    for (const reader of [1, 2, 3]) {
      expect(allowMail("full@example.com", reader, at)).toBe(true)
    }
    for (let i = 0; i < 5; i++) {
      expect(allowMail("full@example.com", 9, at)).toBe(false)
    }
    expect(allowMail("a@example.com", 9, at)).toBe(true)
    expect(allowMail("b@example.com", 9, at)).toBe(true)
    expect(allowMail("c@example.com", 9, at)).toBe(true)
    expect(allowMail("d@example.com", 9, at)).toBe(false)
  })
})

// A reset request counts like a message whether or not one is sent. These
// share the counters above, so each test has an hour of its own here too.
describe("the reset limits", () => {
  const HOUR = 3_600_000
  const DAY = 24 * HOUR

  it("let five requests an hour through for a client", () => {
    const allowed = Array.from({ length: 7 }, (_, i) =>
      resetLimiter.attempt("203.0.113.20", i)
    )
    expect(allowed).toEqual([true, true, true, true, true, false, false])
    expect(resetLimiter.attempt("203.0.113.20", HOUR - 1)).toBe(false)
    expect(resetLimiter.attempt("203.0.113.20", HOUR + 5)).toBe(true)
    expect(resetLimiter.attempt("203.0.113.21", 0)).toBe(true)
  })

  it("refuse a fourth request for one address in an hour, whatever its case", () => {
    const at = 10 * DAY
    expect(allowMailTo("nobody@example.com", at)).toBe(true)
    expect(allowMailTo("Nobody@Example.com", at + 1)).toBe(true)
    expect(allowMailTo("NOBODY@EXAMPLE.COM", at + 2)).toBe(true)
    expect(allowMailTo("nobody@example.com", at + 3)).toBe(false)
    expect(allowMailTo("nobody@example.com", at + HOUR)).toBe(true)
  })

  it("share their counts with confirmation mail", () => {
    const at = 11 * DAY
    for (let i = 0; i < 3; i++) {
      expect(allowMailTo("a@example.com", at)).toBe(true)
    }
    expect(allowMail("A@example.com", 1, at)).toBe(false)
    for (const reader of [2, 3, 4]) {
      expect(allowMail("b@example.com", reader, at)).toBe(true)
    }
    expect(allowMailTo("B@example.com", at)).toBe(false)
  })

  it("refuse the sixty-first request in an hour, for confirmation mail as well", () => {
    const at = 12 * DAY
    for (let i = 0; i < 60; i++) {
      expect(allowMailTo(`r${i}@example.com`, at + i), String(i)).toBe(true)
    }
    expect(allowMailTo("late@example.com", at + 60)).toBe(false)
    expect(allowMail("late@example.com", 900, at + 60)).toBe(false)
    expect(allowMailTo("late@example.com", at + HOUR)).toBe(true)
  })

  it("count a refused request against nothing", () => {
    const at = 13 * DAY
    for (let i = 0; i < 3; i++) allowMailTo("full@example.com", at)
    for (let i = 0; i < 70; i++) {
      expect(allowMailTo("full@example.com", at)).toBe(false)
    }
    // The site's count stands at three, so fifty-seven more go through.
    for (let i = 0; i < 57; i++) {
      expect(allowMailTo(`s${i}@example.com`, at), String(i)).toBe(true)
    }
    expect(allowMailTo("s57@example.com", at)).toBe(false)
  })

  it("refuse a fourth message for one reader in an hour", () => {
    const at = 14 * DAY
    const allowed = [0, 1, 2, 3].map(() => allowMailFor(70, at))
    expect(allowed).toEqual([true, true, true, false])
    expect(allowMailFor(71, at)).toBe(true)
    expect(allowMail("x@example.com", 70, at)).toBe(false)
    expect(allowMailFor(70, at + HOUR)).toBe(true)
  })
})
