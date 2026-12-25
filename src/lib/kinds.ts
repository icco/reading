export const KINDS = ["book", "paper", "fanfic"] as const

export type Kind = (typeof KINDS)[number]

export const KIND_LABELS: Record<Kind, string> = {
  book: "Book",
  paper: "Paper",
  fanfic: "Fanfic",
}

export const KIND_PLURALS: Record<Kind, string> = {
  book: "Books",
  paper: "Papers",
  fanfic: "Fanfic",
}

export function parseKind(value: unknown): Kind | null {
  return KINDS.find((kind) => kind === value) ?? null
}
