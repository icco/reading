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

  // Takes back the newest attempt, for one that succeeded.
  forgive(key: string): void {
    this.failures.set(key, (this.failures.get(key) ?? []).slice(0, -1))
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

// Password checks on the Account page, per reader.
export const loginLimiter = new FailureLimiter()

// Sign-ups from one address in an hour. Every attempt counts and none is
// forgiven, so this one is never reset.
export const signUpLimiter = new FailureLimiter(5, 3_600_000)

// Uncached lookups per reader in ten minutes.
export const lookupLimiter = new FailureLimiter(120, 600_000)

export const API_WINDOW_SECONDS = 300

// API requests per reader, whichever of their keys they use.
export const apiLimiter = new FailureLimiter(300, API_WINDOW_SECONDS * 1000)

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

// Requests for a reset link from one client address in an hour. Every request
// counts and none is forgiven.
export const resetLimiter = new FailureLimiter(5, HOUR_MS)

// Counts a reset request against the address typed and the whole site, as a
// message would, before anyone knows whether the address has an account.
// Past either limit it is refused and counts against neither.
export function allowMailTo(address: string, now = Date.now()): boolean {
  const key = address.toLowerCase()
  if (
    mailToAddress.isBlocked(key, now) ||
    mailFromSite.isBlocked("site", now)
  ) {
    return false
  }
  mailToAddress.recordFailure(key, now)
  mailFromSite.recordFailure("site", now)
  return true
}

// Counts a message against its reader alone.
export function allowMailFor(readerId: number, now = Date.now()): boolean {
  return mailForReader.attempt(String(readerId), now)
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
