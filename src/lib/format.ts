const day = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})

const full = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
})

function utc(date: string): Date {
  return new Date(`${date}T00:00:00Z`)
}

export function formatDay(date: string): string {
  return day.format(utc(date))
}

export function formatDate(date: string): string {
  return full.format(utc(date))
}
