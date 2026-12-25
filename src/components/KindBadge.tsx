import { type Kind, KIND_LABELS } from "@/lib/kinds"

export function KindBadge({ kind }: { kind: Kind }) {
  return (
    <span className="badge badge-outline badge-sm">{KIND_LABELS[kind]}</span>
  )
}
