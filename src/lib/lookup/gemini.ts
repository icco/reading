import { GoogleGenAI } from "@google/genai"
import { z } from "zod"

import { MAX_SUGGESTIONS } from "./rank"
import { type Candidate, candidate, type Env } from "./types"

export const LOOKUP_MODEL = "gemini-3.1-flash-lite"

export interface Gemini {
  findFanfic(query: string, signal: AbortSignal): Promise<Candidate[]>
}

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

const worksList = z.object({ works: z.array(z.unknown()) })

export function parseFanfic(body: unknown): Candidate[] {
  const parsed = worksList.safeParse(body)
  if (!parsed.success) return []
  const seen = new Set<string>()
  const fics = parsed.data.works.flatMap((item) => {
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
  return fics.slice(0, MAX_SUGGESTIONS)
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
      const body = jsonIn(response.text)
      if (!worksList.safeParse(body).success) {
        throw new Error("Gemini answered without a works list")
      }
      return parseFanfic(body)
    },
  }
}
