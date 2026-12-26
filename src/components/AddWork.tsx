"use client"

import { useState } from "react"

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
  if (initial) {
    return (
      <WorkForm
        action={action}
        initial={initial}
        submitLabel="Add to the log"
        withDates
      />
    )
  }
  return (
    <WorkSearch
      onPick={(candidate) =>
        setInitial(valuesOfCandidate(candidate, localDay(new Date())))
      }
      onManual={(title) => setInitial({ ...emptyWork(), title })}
    />
  )
}
