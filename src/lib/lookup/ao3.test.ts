import { describe, expect, it } from "vitest"

import { ao3SearchUrl } from "./ao3"

describe("ao3SearchUrl", () => {
  it("searches AO3 works for the typed text", () => {
    const url = new URL(ao3SearchUrl("Tea & Engines: 100%"))
    expect(url.origin + url.pathname).toBe(
      "https://archiveofourown.org/works/search"
    )
    expect(url.searchParams.get("work_search[query]")).toBe(
      "Tea & Engines: 100%"
    )
  })
})
