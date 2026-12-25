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

export function describeDates(dates: {
  startedOn: string | null
  finishedOn: string | null
}): string {
  const { startedOn, finishedOn } = dates
  if (startedOn && finishedOn) {
    return `${formatDate(startedOn)} to ${formatDate(finishedOn)}`
  }
  if (finishedOn) return `Finished ${formatDate(finishedOn)}`
  if (startedOn) return `Started ${formatDate(startedOn)}`
  return "Reading now"
}

export function doiUrl(doi: string): string {
  const bare = doi.replace(/^\s*(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "")
  const path = bare.split("/").map(encodeURIComponent).join("/")
  return `https://doi.org/${path}`
}

export function hostOf(url: string): string {
  return URL.canParse(url) ? new URL(url).host : url
}

export function formatMoment(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(moment)
}
