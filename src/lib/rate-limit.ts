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
