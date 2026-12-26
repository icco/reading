"use client"

import {
  type KeyboardEvent,
  useActionState,
  useEffect,
  useId,
  useState,
} from "react"

import { localDay } from "@/lib/format"
import { type Kind, KIND_LABELS, KINDS } from "@/lib/kinds"
import type { Candidate } from "@/lib/lookup/types"
import type { WorkFormAction, WorkFormState } from "@/lib/work-form"

import { KindBadge } from "./KindBadge"
import { SubmitButton } from "./SubmitButton"

interface Found {
  query: string
  items: Candidate[]
  error?: string
}

const PAUSE_MS = 300

function normalized(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

async function fetchSuggestions(
  query: string,
  signal: AbortSignal
): Promise<{ items: Candidate[]; error?: string }> {
  const params = new URLSearchParams({ q: query })
  const response = await fetch(`/add/lookup?${params}`, { signal })
  const body = await response.json().catch(() => ({}))
  if (response.status === 429) return { items: [], error: body.error }
  if (!response.ok) throw new Error(`Lookup answered ${response.status}`)
  return { items: body.suggestions ?? [] }
}

function detail(item: Candidate): string {
  const venue = item.kind === "paper" ? item.venue : null
  return [item.creators, venue, item.year].filter(Boolean).join(", ")
}

export function QuickAdd({
  action,
  onPick,
  onDetails,
}: {
  action: WorkFormAction
  onPick(candidate: Candidate): void
  onDetails(title: string, kind: Kind | null): void
}) {
  const id = useId()
  const [state, submit] = useActionState(
    (previous: WorkFormState, form: FormData) => {
      form.set("finishedOn", localDay(new Date()))
      return action(previous, form)
    },
    {}
  )
  const [kind, setKind] = useState<Kind | null>(null)
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const query = normalized(text)
  // No catalog a server can search covers fanfic.
  const searching = query.length >= 3 && kind !== "fanfic"

  useEffect(() => {
    if (!searching) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const answer = await fetchSuggestions(query, controller.signal)
        if (controller.signal.aborted) return
        setFound({ query, ...answer })
      } catch (failure) {
        if (controller.signal.aborted) return
        console.error(failure)
        setFound({ query, items: [] })
      }
    }, PAUSE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, searching])

  const items = found?.items ?? []
  const showList = open && searching && items.length > 0
  const activeIndex = showList
    ? items.findIndex((item) => item.id === active)
    : -1
  const optionId = (index: number) => `${id}-option-${index}`
  const limited = searching && found?.query === query ? found.error : undefined

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setOpen(true)
      if (items.length === 0) return
      const step = event.key === "ArrowDown" ? 1 : -1
      const from = activeIndex === -1 && step === -1 ? 0 : activeIndex
      setActive(items[(from + step + items.length) % items.length].id)
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault()
      onPick(items[activeIndex])
    } else if (event.key === "Escape") {
      setOpen(false)
      setActive(null)
    }
  }

  return (
    <form
      action={submit}
      // React resets the form after the action, which would clear the kind.
      onReset={(event) => event.preventDefault()}
      className="mt-6 flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-input`} className="text-sm font-medium">
          What did you read?
        </label>
        <input
          id={`${id}-input`}
          name="title"
          required
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          autoComplete="off"
          maxLength={300}
          placeholder="A title"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setOpen(true)
            setActive(null)
          }}
          onKeyDown={onKeyDown}
          className="input w-full"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <fieldset className="flex gap-x-6">
          <legend className="sr-only">Kind</legend>
          {KINDS.map((option) => (
            <label key={option} className="flex items-center gap-2">
              <input
                type="radio"
                name="kind"
                value={option}
                required
                checked={kind === option}
                onChange={() => setKind(option)}
                className="radio radio-sm"
              />
              {KIND_LABELS[option]}
            </label>
          ))}
        </fieldset>
        <SubmitButton>Add to the log</SubmitButton>
        <button
          type="button"
          onClick={() => onDetails(text.trim(), kind)}
          className="link text-sm"
        >
          Add details first
        </button>
      </div>
      <p role="alert" className="text-sm text-error empty:hidden">
        {state.error}
      </p>
      <p role="status" className="text-sm opacity-70 empty:hidden">
        {limited}
      </p>
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Suggestions"
          className="flex flex-col rounded-box border border-base-300 p-1"
        >
          {items.map((item, index) => (
            <li
              key={item.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(item)}
              className={`flex cursor-pointer items-center gap-3 rounded-field p-2 hover:bg-base-200 ${index === activeIndex ? "bg-base-200" : ""}`}
            >
              {item.cover && (
                // Covers are tiny, so they skip the image optimizer.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.cover}
                  alt=""
                  width={32}
                  height={48}
                  loading="lazy"
                  className="h-12 w-8 shrink-0 object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-medium">{item.title}</div>
                <div className="text-sm opacity-70">{detail(item)}</div>
              </div>
              <KindBadge kind={item.kind} />
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
