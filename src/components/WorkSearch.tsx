"use client"

import { type KeyboardEvent, useEffect, useId, useState } from "react"

import { ao3SearchUrl } from "@/lib/lookup/ao3"
import type { Candidate } from "@/lib/lookup/types"

import { KindBadge } from "./KindBadge"

interface Found {
  query: string
  items: Candidate[]
  error?: string
}

const AO3 = "ao3"
const NONE = "none"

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

export function WorkSearch({
  onPick,
  onFanfic,
  onManual,
}: {
  onPick(candidate: Candidate): void
  onFanfic(title: string): void
  onManual(title: string): void
}) {
  const id = useId()
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const query = normalized(text)

  useEffect(() => {
    if (query.length < 3) return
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
  }, [query])

  const items = found?.items ?? []
  const ao3Index = items.length
  const noneIndex = items.length + 1
  const total = items.length + 2
  const showList = open && query.length >= 3
  const keys = [...items.map((item) => item.id), AO3, NONE]
  const activeIndex = showList && active !== null ? keys.indexOf(active) : -1
  const optionId = (index: number) => `${id}-option-${index}`
  const settled = found?.query === query
  const status = !settled
    ? "Searching"
    : (found.error ?? (items.length === 0 ? "No matches" : ""))

  function choose(index: number) {
    const item = items[index]
    if (item) onPick(item)
    else if (index === ao3Index) {
      window.open(ao3SearchUrl(query), "_blank", "noopener")
      onFanfic(query)
    } else onManual(text.trim())
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setOpen(true)
      const step = event.key === "ArrowDown" ? 1 : -1
      const next =
        activeIndex === -1
          ? step === 1
            ? 0
            : total - 1
          : (activeIndex + step + total) % total
      setActive(keys[next])
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault()
      choose(activeIndex)
    } else if (event.key === "Escape") {
      setOpen(false)
      setActive(null)
    }
  }

  return (
    <div className="mt-6 flex flex-col gap-2">
      <label htmlFor={`${id}-input`} className="text-sm font-medium">
        What did you read?
      </label>
      <input
        id={`${id}-input`}
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          activeIndex >= 0 ? optionId(activeIndex) : undefined
        }
        autoComplete="off"
        maxLength={300}
        placeholder="A title, maybe with an author"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setOpen(true)
          setActive(null)
        }}
        onKeyDown={onKeyDown}
        className="input w-full"
      />
      {showList && (
        <>
          <p role="status" className="text-sm opacity-70 empty:hidden">
            {status}
          </p>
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
                onClick={() => choose(index)}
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
            <li
              id={optionId(ao3Index)}
              role="option"
              aria-selected={activeIndex === ao3Index}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(ao3Index)}
              className={`cursor-pointer rounded-field p-2 hover:bg-base-200 ${activeIndex === ao3Index ? "bg-base-200" : ""}`}
            >
              Search AO3 for “{query}”
            </li>
            <li
              id={optionId(noneIndex)}
              role="option"
              aria-selected={activeIndex === noneIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(noneIndex)}
              className={`cursor-pointer rounded-field p-2 hover:bg-base-200 ${activeIndex === noneIndex ? "bg-base-200" : ""}`}
            >
              None of these
            </li>
          </ul>
        </>
      )}
      <div>
        <button
          type="button"
          onClick={() => onManual(text.trim())}
          className="link text-sm"
        >
          Fill it in yourself
        </button>
      </div>
    </div>
  )
}
