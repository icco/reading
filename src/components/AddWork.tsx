"use client"

import { useEffect, useRef, useState } from "react"

import { localDay } from "@/lib/format"
import {
  emptyWork,
  valuesOfCandidate,
  type WorkFormAction,
  type WorkValues,
} from "@/lib/work-form"

import { QuickAdd } from "./QuickAdd"
import { WorkForm } from "./WorkForm"

export function AddWork({ action }: { action: WorkFormAction }) {
  const [initial, setInitial] = useState<WorkValues | null>(null)
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (initial)
      form.current?.querySelector<HTMLElement>("[name=title]")?.focus()
  }, [initial])
  if (initial) {
    return (
      <div ref={form}>
        <WorkForm
          action={action}
          initial={initial}
          submitLabel="Add to the log"
        />
      </div>
    )
  }
  return (
    <QuickAdd
      action={action}
      onPick={(candidate, typed) =>
        setInitial({
          ...valuesOfCandidate(candidate, localDay(new Date())),
          ...typed,
        })
      }
      onDetails={(title, typed) =>
        setInitial({ ...emptyWork(), title, ...typed })
      }
    />
  )
}
