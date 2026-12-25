import { describe, expect, it } from "vitest"

import { formatDate, formatDay } from "./format"
import { groupByYear } from "./years"

const row = (id: number, finishedOn: string | null) => ({ id, finishedOn })

describe("groupByYear", () => {
  it("splits unfinished readings from the years", () => {
    expect(
      groupByYear([row(1, null), row(2, "2026-01-01"), row(3, "2025-12-31")])
    ).toEqual({
      current: [row(1, null)],
      years: [
        { year: 2026, rows: [row(2, "2026-01-01")] },
        { year: 2025, rows: [row(3, "2025-12-31")] },
      ],
    })
  })

  it("keeps the order of rows inside a year", () => {
    const rows = [
      row(1, "2026-12-03"),
      row(2, "2026-03-05"),
      row(3, "2026-03-05"),
    ]
    expect(groupByYear(rows).years).toEqual([{ year: 2026, rows }])
  })

  it("puts the newest year first whatever the input order", () => {
    const years = groupByYear([
      row(1, "2019-05-05"),
      row(2, "2026-01-01"),
      row(3, "2019-01-01"),
    ]).years
    expect(years.map((group) => group.year)).toEqual([2026, 2019])
    expect(years[1].rows.map((r) => r.id)).toEqual([1, 3])
  })

  it("is empty for no rows", () => {
    expect(groupByYear([])).toEqual({ current: [], years: [] })
  })
})

describe("dates", () => {
  it("are shown as a short day", () => {
    expect(formatDay("2026-12-03")).toBe("Dec 3")
    expect(formatDay("2025-12-31")).toBe("Dec 31")
    expect(formatDay("2026-01-01")).toBe("Jan 1")
  })

  it("are shown in full with the year", () => {
    expect(formatDate("2026-12-03")).toBe("Dec 3, 2026")
    expect(formatDate("2025-12-31")).toBe("Dec 31, 2025")
  })
})
