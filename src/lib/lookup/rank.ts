import type { Candidate } from "./types"

export const MAX_SUGGESTIONS = 5

function comparable(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
}

function tier(wanted: string, item: Candidate): number {
  const title = comparable(item.title)
  if (title === wanted) return 0
  if (title.startsWith(wanted)) return 1
  const words = comparable(`${item.title} ${item.creators}`).split(" ")
  if (wanted.split(" ").every((word) => words.includes(word))) return 2
  if (title && wanted.startsWith(`${title} `)) return 3
  return 4
}

// Within a tier, take each catalog's best in turn, so one catalog cannot fill every slot.
export function fallbackOrder(
  query: string,
  candidates: Candidate[]
): Candidate[] {
  const wanted = comparable(query)
  const sources = [...new Set(candidates.map((item) => item.source))]
  const seen = new Map<string, number>()
  return candidates
    .map((item) => {
      const turn = seen.get(item.source) ?? 0
      seen.set(item.source, turn + 1)
      return {
        item,
        tier: tier(wanted, item),
        turn,
        source: sources.indexOf(item.source),
      }
    })
    .sort((a, b) => a.tier - b.tier || a.turn - b.turn || a.source - b.source)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ item }) => item)
}
