import type { Candidate } from "./types"

export const MAX_SUGGESTIONS = 5

function comparable(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\p{M}'’]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
}

const NO_MATCH = 4

function tier(wanted: string, item: Candidate): number {
  const title = comparable(item.title)
  if (title === wanted) return 0
  if (title.startsWith(wanted)) return 1
  const words = comparable(`${item.title} ${item.creators}`).split(" ")
  const typed = wanted.split(" ")
  if (typed.every((part) => words.some((word) => word.startsWith(part))))
    return 2
  if (title && wanted.startsWith(`${title} `)) return 3
  return NO_MATCH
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
    .filter((ranked) => ranked.tier < NO_MATCH)
    .sort((a, b) => a.tier - b.tier || a.turn - b.turn || a.source - b.source)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ item }) => item)
}
