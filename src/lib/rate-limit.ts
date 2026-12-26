const SWEEP_MS = 60_000

export class FailureLimiter {
  private readonly failures = new Map<string, number[]>()
  private lastSweep = -Infinity

  constructor(
    private readonly max = 5,
    private readonly windowMs = 900_000
  ) {}

  get size(): number {
    return this.failures.size
  }

  isBlocked(key: string, now = Date.now()): boolean {
    return this.recent(key, now).length >= this.max
  }

  // Counts the attempt before its slow check, so guesses sent together
  // cannot all get past the limit. Reset the key when the attempt succeeds.
  attempt(key: string, now = Date.now()): boolean {
    if (this.isBlocked(key, now)) return false
    this.recordFailure(key, now)
    return true
  }

  recordFailure(key: string, now = Date.now()): void {
    if (now - this.lastSweep >= SWEEP_MS) this.sweep(now)
    this.failures.set(key, [...this.recent(key, now), now])
  }

  reset(key: string): void {
    this.failures.delete(key)
  }

  private recent(key: string, now: number): number[] {
    const times = this.failures.get(key) ?? []
    return times.filter((time) => now - time < this.windowMs)
  }

  private sweep(now: number): void {
    this.lastSweep = now
    for (const key of this.failures.keys()) {
      if (this.recent(key, now).length === 0) this.failures.delete(key)
    }
  }
}

export const loginLimiter = new FailureLimiter()

// Sign-ups from one address in an hour. Every attempt counts and none is
// forgiven, so this one is never reset.
export const signUpLimiter = new FailureLimiter(5, 3_600_000)

// Uncached lookups per reader in ten minutes. Each one can cost a Gemini call.
export const lookupLimiter = new FailureLimiter(120, 600_000)

const HOUR_MS = 3_600_000
const mailToAddress = new FailureLimiter(3, HOUR_MS)
const mailForReader = new FailureLimiter(3, HOUR_MS)
const mailFromSite = new FailureLimiter(60, HOUR_MS)

// Counts a message against its address, its reader and the whole site. A
// message past any of the three limits is refused and counts against none.
export function allowMail(
  address: string,
  readerId: number,
  now = Date.now()
): boolean {
  const counts: [FailureLimiter, string][] = [
    [mailToAddress, address.toLowerCase()],
    [mailForReader, String(readerId)],
    [mailFromSite, "site"],
  ]
  if (counts.some(([limiter, key]) => limiter.isBlocked(key, now))) return false
  for (const [limiter, key] of counts) limiter.recordFailure(key, now)
  return true
}

const MAX_ADDRESS_LENGTH = 100

// A client can put anything at the front of X-Forwarded-For. The entry the
// nearest proxy appended is the last one, so that is the one to count against.
export function clientAddress(forwardedFor: string | null): string {
  const entries = (forwardedFor ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  return entries.at(-1)?.slice(0, MAX_ADDRESS_LENGTH) ?? "unknown"
}
