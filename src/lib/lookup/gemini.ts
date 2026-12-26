import { GoogleGenAI } from "@google/genai"
import { z } from "zod"

import type { Ranked } from "./rank"
import { type Candidate, candidate, type Env } from "./types"

export const LOOKUP_MODEL = "gemini-3.5-flash-lite"

export interface Gemini {
  rank(
    query: string,
    candidates: Candidate[],
    signal: AbortSignal
  ): Promise<Ranked[]>
  findFanfic(query: string, signal: AbortSignal): Promise<Candidate[]>
}

const rankingSchema = z.object({
  ranking: z.array(z.object({ id: z.string(), kind: z.string().optional() })),
})

function jsonIn(text: string | undefined): unknown {
  if (!text) return null
  for (const attempt of [text, /\{[\s\S]*\}/.exec(text)?.[0]]) {
    if (!attempt) continue
    try {
      return JSON.parse(attempt)
    } catch {
      continue
    }
  }
  return null
}

export function parseRanking(text: string | undefined): Ranked[] {
  const parsed = rankingSchema.safeParse(jsonIn(text))
  return parsed.success ? parsed.data.ranking : []
}

const fanficWork = z.object({
  title: z.string(),
  authors: z.array(z.string()).optional(),
  fandom: z.string().optional(),
  url: z.string(),
})

function ao3Work(url: string): string | null {
  if (!URL.canParse(url)) return null
  const parsed = new URL(url)
  if (parsed.hostname !== "archiveofourown.org") return null
  const work = /^\/works\/(\d+)(?:\/chapters\/\d+)?\/?$/.exec(parsed.pathname)
  return work ? work[1] : null
}

export function parseFanfic(body: unknown): Candidate[] {
  const parsed = z.object({ works: z.array(z.unknown()) }).safeParse(body)
  if (!parsed.success) return []
  const seen = new Set<string>()
  return parsed.data.works.flatMap((item) => {
    const work = fanficWork.safeParse(item)
    if (!work.success) return []
    const id = ao3Work(work.data.url)
    const title = work.data.title.trim()
    if (!id || !title || seen.has(id)) return []
    seen.add(id)
    return [
      candidate({
        id: `web:${id}`,
        source: "web",
        kind: "fanfic",
        title,
        creators: (work.data.authors ?? []).join(", "),
        url: `https://archiveofourown.org/works/${id}`,
        fandom: work.data.fandom?.trim() || null,
      }),
    ]
  })
}

const rankingJsonSchema = {
  type: "object",
  properties: {
    ranking: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          kind: { type: "string", enum: ["book", "paper", "fanfic"] },
        },
        required: ["id"],
      },
    },
  },
  required: ["ranking"],
}

const fanficJsonSchema = {
  type: "object",
  properties: {
    works: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          authors: { type: "array", items: { type: "string" } },
          fandom: { type: "string" },
          url: { type: "string" },
        },
        required: ["title", "url"],
      },
    },
  },
  required: ["works"],
}

function rankPrompt(query: string, candidates: Candidate[]): string {
  const list = candidates.map(
    ({ id, kind, title, creators, venue, fandom, year }) => ({
      id,
      kind,
      title,
      creators,
      venue,
      fandom,
      year,
    })
  )
  return [
    "A reader is logging something they read and typed the text below.",
    "Pick the candidates they most likely mean, best first, at most 5.",
    "Leave out candidates that do not match. Set kind only if the listed kind is wrong.",
    `Typed: ${JSON.stringify(query)}`,
    `Candidates: ${JSON.stringify(list)}`,
  ].join("\n")
}

function fanficPrompt(query: string): string {
  return [
    "Search archiveofourown.org for fan fiction works matching the text a reader typed.",
    "Return up to 5 works that exist on AO3, with their exact work address (https://archiveofourown.org/works/<number>), title, authors and fandom.",
    "Return an empty list if you find none. Never guess an address.",
    `Typed: ${JSON.stringify(query)}`,
  ].join("\n")
}

export function geminiFromEnv(env: Env = process.env): Gemini | null {
  const apiKey = env.GEMINI_API_KEY
  if (!apiKey) return null
  const baseUrl = env.GOOGLE_GEMINI_BASE_URL
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta", ...(baseUrl ? { baseUrl } : {}) },
  })
  return {
    async rank(query, candidates, signal) {
      const response = await ai.models.generateContent({
        model: LOOKUP_MODEL,
        contents: rankPrompt(query, candidates),
        config: {
          abortSignal: signal,
          responseMimeType: "application/json",
          responseJsonSchema: rankingJsonSchema,
        },
      })
      return parseRanking(response.text)
    },
    async findFanfic(query, signal) {
      const response = await ai.models.generateContent({
        model: LOOKUP_MODEL,
        contents: fanficPrompt(query),
        config: {
          abortSignal: signal,
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          responseJsonSchema: fanficJsonSchema,
        },
      })
      return parseFanfic(jsonIn(response.text))
    },
  }
}
