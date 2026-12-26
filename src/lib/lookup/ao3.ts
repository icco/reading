// AO3 refuses requests from servers, so the reader's own browser runs the search.
export function ao3SearchUrl(query: string): string {
  const url = new URL("https://archiveofourown.org/works/search")
  url.searchParams.set("work_search[query]", query)
  return url.href
}
