import type { Candidate } from "./types"

export const MAX_SUGGESTIONS = 5

function comparable(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
}

export function fallbackOrder(
  query: string,
  candidates: Candidate[]
): Candidate[] {
  const wanted = comparable(query)
  const tier = (item: Candidate) => {
    const title = comparable(item.title)
    if (title === wanted) return 0
    if (title.startsWith(wanted)) return 1
    return 2
  }
  return candidates
    .map((item, index) => ({ item, index, tier: tier(item) }))
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ item }) => item)
}
