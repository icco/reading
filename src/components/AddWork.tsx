"use client"

import { useEffect, useRef, useState } from "react"

import { localDay } from "@/lib/format"
import {
  emptyWork,
  valuesOfCandidate,
  type WorkFormAction,
  type WorkValues,
} from "@/lib/work-form"

import { WorkForm } from "./WorkForm"
import { WorkSearch } from "./WorkSearch"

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
          withDates
        />
      </div>
    )
  }
  return (
    <WorkSearch
      onPick={(candidate) =>
        setInitial(valuesOfCandidate(candidate, localDay(new Date())))
      }
      onFanfic={(title) =>
        setInitial({
          ...emptyWork(),
          kind: "fanfic",
          title,
          finishedOn: localDay(new Date()),
        })
      }
      onManual={(title) => setInitial({ ...emptyWork(), title })}
    />
  )
}
