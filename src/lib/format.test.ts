import { describe, expect, it } from "vitest"

import { describeDates, doiUrl, formatMoment, hostOf, localDay } from "./format"

describe("localDay", () => {
  it("is the day where the code runs, not in UTC", () => {
    expect(localDay(new Date(2026, 11, 3, 23, 30))).toBe("2026-12-03")
    expect(localDay(new Date(2026, 0, 9, 0, 5))).toBe("2026-01-09")
  })
})

describe("describeDates", () => {
  it("gives the span when both dates are set", () => {
    expect(
      describeDates({ startedOn: "2026-02-20", finishedOn: "2026-03-05" })
    ).toBe("Feb 20, 2026 to Mar 5, 2026")
  })

  it("names the one date that is set", () => {
    expect(describeDates({ startedOn: null, finishedOn: "2026-06-10" })).toBe(
      "Finished Jun 10, 2026"
    )
    expect(describeDates({ startedOn: "2026-04-01", finishedOn: null })).toBe(
      "Started Apr 1, 2026"
    )
  })

  it("says reading now without dates", () => {
    expect(describeDates({ startedOn: null, finishedOn: null })).toBe(
      "Reading now"
    )
  })
})

describe("doiUrl", () => {
  it.each([
    "10.5555/3295222.3295349",
    "doi:10.5555/3295222.3295349",
    "DOI: 10.5555/3295222.3295349",
    "https://doi.org/10.5555/3295222.3295349",
    "http://dx.doi.org/10.5555/3295222.3295349",
  ])("links %s to doi.org", (doi) => {
    expect(doiUrl(doi)).toBe("https://doi.org/10.5555/3295222.3295349")
  })

  it("does not escape a pasted link's escapes a second time", () => {
    expect(
      doiUrl(
        "https://doi.org/10.1002/(SICI)1097-4571(199009)41:6%3C391::AID-ASI1%3E3.0.CO;2-9"
      )
    ).toBe(
      "https://doi.org/10.1002/(SICI)1097-4571(199009)41%3A6%3C391%3A%3AAID-ASI1%3E3.0.CO%3B2-9"
    )
  })

  it("links a pasted link and the bare DOI to the same place", () => {
    expect(doiUrl("https://doi.org/10.1000/a%20b%3Cc%3E")).toBe(
      doiUrl("10.1000/a b<c>")
    )
  })

  it("keeps a percent sign in a pasted link that is no escape", () => {
    expect(doiUrl("https://doi.org/10.1000/50%")).toBe(
      "https://doi.org/10.1000/50%25"
    )
  })

  it("takes a percent sign in a bare DOI as typed", () => {
    expect(doiUrl("10.1000/a%2Fb")).toBe("https://doi.org/10.1000/a%252Fb")
  })

  it("escapes characters that would break the link", () => {
    expect(doiUrl('10.1/a b"<c>?x#y')).toBe(
      "https://doi.org/10.1/a%20b%22%3Cc%3E%3Fx%23y"
    )
  })
})

describe("hostOf", () => {
  it("shows a link by its host", () => {
    expect(hostOf("https://www.example.com/a/b?c=d")).toBe("www.example.com")
    expect(hostOf("http://example.com:8080")).toBe("example.com:8080")
  })

  it("falls back to the text for something that is not a link", () => {
    expect(hostOf("not a link")).toBe("not a link")
  })
})

describe("formatMoment", () => {
  it("shows the day in the given time zone", () => {
    const late = new Date("2026-12-04T02:30:00Z")
    expect(formatMoment(late, "America/New_York")).toBe("Dec 3, 2026")
    expect(formatMoment(late, "UTC")).toBe("Dec 4, 2026")
  })
})
