import { parseKind } from "../kinds"
import type { Candidate } from "./types"

export const MAX_SUGGESTIONS = 5

export interface Ranked {
  id: string
  kind?: string
}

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

export function applyRanking(
  candidates: Candidate[],
  ranking: Ranked[]
): Candidate[] {
  const byId = new Map(candidates.map((item) => [item.id, item]))
  const ranked: Candidate[] = []
  for (const { id, kind } of ranking) {
    const item = byId.get(id)
    if (!item) continue
    byId.delete(id)
    ranked.push({ ...item, kind: parseKind(kind) ?? item.kind })
    if (ranked.length === MAX_SUGGESTIONS) break
  }
  return ranked
}
