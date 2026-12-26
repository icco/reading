"use client"

import { type KeyboardEvent, useEffect, useId, useState } from "react"

import type { Candidate } from "@/lib/lookup/types"

import { KindBadge } from "./KindBadge"

type Mode = "catalog" | "fanfic"

interface Found {
  query: string
  items: Candidate[]
}

const NONE = "none"

const CATALOG_PAUSE_MS = 300
const FANFIC_PAUSE_MS = 1000

function normalized(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

async function fetchSuggestions(
  query: string,
  mode: Mode,
  signal: AbortSignal
): Promise<{ items: Candidate[]; error?: string }> {
  const params = new URLSearchParams({ q: query })
  if (mode === "fanfic") params.set("fanfic", "1")
  const response = await fetch(`/add/lookup?${params}`, { signal })
  const body = await response.json().catch(() => ({}))
  if (response.status === 429) return { items: [], error: body.error }
  if (!response.ok) throw new Error(`Lookup answered ${response.status}`)
  return { items: body.suggestions ?? [] }
}

function detail(item: Candidate): string {
  const parts =
    item.kind === "paper"
      ? [item.venue, item.year]
      : item.kind === "fanfic"
        ? [
            item.fandom,
            item.wordCount === null
              ? null
              : `${item.wordCount.toLocaleString()} words`,
          ]
        : [item.year]
  return [item.creators, ...parts].filter(Boolean).join(", ")
}

export function WorkSearch({
  onPick,
  onManual,
}: {
  onPick(candidate: Candidate): void
  onManual(title: string): void
}) {
  const id = useId()
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<Found | null>(null)
  const [fanfic, setFanfic] = useState<Found | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const query = normalized(text)

  useEffect(() => {
    if (query.length < 3) return
    const controller = new AbortController()
    const run = (mode: Mode) => async () => {
      if (mode === "catalog") setPending(query)
      try {
        const found = await fetchSuggestions(query, mode, controller.signal)
        if (controller.signal.aborted) return
        if (mode === "fanfic") {
          setFanfic({ query, items: found.items })
          return
        }
        setCatalog({ query, items: found.items })
        setError(found.error ?? null)
        setPending(null)
      } catch (failure) {
        if (controller.signal.aborted) return
        console.error(failure)
        if (mode === "catalog") {
          setCatalog({ query, items: [] })
          setPending(null)
        }
      }
    }
    const timers = [
      setTimeout(run("catalog"), CATALOG_PAUSE_MS),
      setTimeout(run("fanfic"), FANFIC_PAUSE_MS),
    ]
    return () => {
      timers.forEach(clearTimeout)
      controller.abort()
    }
  }, [query])

  const catalogItems = catalog?.items ?? []
  const fanficItems =
    fanfic && fanfic.query === catalog?.query
      ? fanfic.items.filter(
          (fic) => !catalogItems.some((item) => item.id === fic.id)
        )
      : []
  const items = [...catalogItems, ...fanficItems]
  const total = items.length + 1
  const showList = open && query.length >= 3
  const keys = [...items.map((item) => item.id), NONE]
  const activeIndex = showList && active !== null ? keys.indexOf(active) : -1
  const optionId = (index: number) => `${id}-option-${index}`
  const searching = pending === query
  const status = error
    ? error
    : searching
      ? "Searching"
      : catalog?.query === query && items.length === 0
        ? "No matches"
        : ""

  function choose(index: number) {
    const item = items[index]
    if (item) onPick(item)
    else onManual(text.trim())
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
              id={optionId(items.length)}
              role="option"
              aria-selected={activeIndex === items.length}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(items.length)}
              className={`cursor-pointer rounded-field p-2 hover:bg-base-200 ${activeIndex === items.length ? "bg-base-200" : ""}`}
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
