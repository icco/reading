export interface YearGroup<T> {
  year: number
  rows: T[]
}

export function groupByYear<T extends { finishedOn: string | null }>(
  rows: T[]
): { current: T[]; years: YearGroup<T>[] } {
  const current: T[] = []
  const byYear = new Map<number, T[]>()
  for (const row of rows) {
    if (!row.finishedOn) {
      current.push(row)
      continue
    }
    const year = Number(row.finishedOn.slice(0, 4))
    byYear.set(year, [...(byYear.get(year) ?? []), row])
  }
  const years = [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, rows]) => ({ year, rows }))
  return { current, years }
}
