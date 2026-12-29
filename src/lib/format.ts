// The rel of a link a reader wrote. Anyone can sign up and publish a log, so
// its links must not pass ranking on.
export const UNTRUSTED = "nofollow ugc noopener noreferrer"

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

const DOI_LINK = /^\s*https?:\/\/(dx\.)?doi\.org\//i

function unescaped(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch (error) {
    // A percent sign that is no escape: keep the text as typed.
    if (error instanceof URIError) return text
    throw error
  }
}

// A pasted doi.org link arrives escaped already; a bare DOI is taken as typed.
export function doiUrl(doi: string): string {
  const bare = DOI_LINK.test(doi)
    ? unescaped(doi.replace(DOI_LINK, ""))
    : doi.replace(/^\s*doi:\s*/i, "")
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

export function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
