# Add lookup: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The add page starts with one box that suggests works from online catalogs as the reader types, and picking one opens the work form already filled in.

**Architecture:** `src/lib/lookup/` turns a query into suggestions: catalog sources (Open Library, Crossref, OpenAlex when keyed) run together and are ordered by title match, and Gemini with Google Search finds AO3 fics on a longer pause. A GET Route Handler at `/add/lookup` serves them to a client combobox, because Next.js runs a client's Server Actions one at a time. Picking a suggestion mounts the existing `WorkForm` with values from the suggestion; `addWork` does not change.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, zod, `@google/genai` (new) through LiteLLM, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-add-lookup-design.md`

## Global Constraints

- Identifiers and numbers (ISBN, DOI, word count, year) come only from a catalog record. Gemini only finds fanfic. A fanfic URL from Gemini is kept only when it matches `^https://archiveofourown\.org/works/\d+$` after dropping a `/chapters/...` tail, query and hash.
- Queries are trimmed with inner whitespace collapsed, then 3 to 300 characters; anything else answers 400.
- At most 5 catalog suggestions plus up to 5 fanfic ones. Each catalog source asks for at most 5 records and has a 3 second timeout. The fanfic search has a 15 second timeout.
- Per-reader limit: 120 uncached lookups per 10 minutes, `new FailureLimiter(120, 600_000)`, keyed by reader id. A cached answer does not count. Over the limit: status 429, body `{ "error": "Too many lookups, try again in a few minutes." }`.
- Results are cached in memory for 10 minutes by mode and normalized query (lower case), at most 500 entries. A result in which any source failed is not cached.
- Model: `gemini-3.5-flash-lite` (the cheapest the gateway routes on 2026-12-26). Confirm it is still the cheapest Gemini model in icco.me `mist/litellm/config.yaml` and that it supports the Google Search tool; if not, pick the cheapest that does, and say which in the PR.
- Env vars, all server-side: `GEMINI_API_KEY`, `GOOGLE_GEMINI_BASE_URL`, `LOOKUP_CONTACT` (Crossref `mailto`), `OPENALEX_API_KEY` (optional), and `OPEN_LIBRARY_URL`, `CROSSREF_URL`, `OPENALEX_URL` defaulting to `https://openlibrary.org`, `https://api.crossref.org`, `https://api.openalex.org`. No personal address in code.
- Without `GEMINI_API_KEY` the lookup still works, with no fanfic suggestions.
- Copy: box label "What did you read?", link "Fill it in yourself", last row "None of these", empty state "No matches".
- After picking a suggestion, Finished is today in the browser's time zone and Started is empty. "Fill it in yourself" and "None of these" leave both empty and put the typed text in Title.
- Project rules from `AGENTS.md`: two spaces, double quotes, no semicolons; fictional names in tests (Ada, Grace); no root `loading.tsx`; no comments unless a non-obvious why.

## Review Focus

- A late answer to an older query must never replace a newer one: type "dune", pause, type "dune messiah" while the first request is slow. Test in Task 4 (e2e with a delayed fake response).
- A catalog record missing fields (no author, no ISBN, no year, Crossref title with `<i>` tags, an empty `title` array) must give a usable suggestion or be skipped, never throw. Tests in Task 1.
- Gemini fanfic answers that are not JSON, name non-AO3 addresses or repeat a work must give fewer suggestions, never an error. Tests in Task 2.
- A signed-out request to `/add/lookup` answers 401 and runs no source. Test in Task 3 and the smoke test.
- Keyboard use: arrow keys wrap through suggestions and "None of these", Enter picks, Escape closes and keeps the typed text. Test in Task 4.

## Amendments

- 2026-12-26, after Task 2: AI ranking dropped (Nat's call after Gemini measured 4.5 to 5 seconds per call through LiteLLM). `Gemini.rank`, `applyRanking`, `parseRanking` and `Ranked` are removed; `fallbackOrder` is the catalog order. Task 2 steps that mention ranking are history.

---

### Task 1: Candidates and catalog sources

**Files:**

- Create: `src/lib/lookup/types.ts`, `src/lib/lookup/sources.ts`, `src/lib/lookup/cache.ts`
- Create fixtures: `src/lib/lookup/fixtures/openlibrary.json`, `crossref.json`, `openalex.json` (trimmed real responses for "the dispossessed" and "attention is all you need")
- Test: `src/lib/lookup/sources.test.ts`, `src/lib/lookup/cache.test.ts`

**Interfaces:**

- Produces:

```ts
export type SourceName = "openlibrary" | "crossref" | "openalex" | "web"
export interface Candidate {
  id: string // `${source}:${key}`
  source: SourceName
  kind: Kind
  title: string
  creators: string // ", "-joined
  url: string | null
  isbn: string | null
  venue: string | null
  doi: string | null // bare, no https://doi.org/
  fandom: string | null
  wordCount: number | null
  year: number | null
  cover: string | null // only https://covers.openlibrary.org/...
}
// null means the source failed; [] means it found nothing.
export type Source = (
  query: string,
  signal: AbortSignal
) => Promise<Candidate[] | null>
export function parseOpenLibrary(body: unknown): Candidate[]
export function parseCrossref(body: unknown): Candidate[]
export function parseOpenAlex(body: unknown): Candidate[]
export function catalogSources(env?: NodeJS.ProcessEnv): Source[]
export class TtlCache<T> {
  constructor(ttlMs: number, maxEntries: number)
  get(key: string, now?: number): T | undefined
  set(key: string, value: T, now?: number): void
}
```

- [ ] **Step 1: Write failing parser tests.** From the fixtures: Open Library gives a book "The Dispossessed" by "Ursula K. Le Guin", year 1974, an ISBN-13 (prefer the first 13-digit ISBN starting 978 or 979, else the first), url `https://openlibrary.org/works/<key>`, cover `https://covers.openlibrary.org/b/id/<cover_i>-M.jpg`. Crossref gives a paper with tags stripped from the title, authors as "Given Family", `container-title[0]` as venue, bare DOI, year from `issued.date-parts[0][0]`. OpenAlex gives a paper with the `https://doi.org/` prefix removed and `primary_location.source.display_name` as venue. Records with no usable title are skipped; a body that is not the expected shape gives `[]`. Each test also asserts `wordCount` and `fandom` are null.
- [ ] **Step 2: Write failing source tests** with a stubbed `fetch` (`vi.stubGlobal`): a 500, a network error and an abort each give `null`; Crossref's request carries `mailto=<LOOKUP_CONTACT>` only when set; OpenAlex is absent from `catalogSources` without `OPENALEX_API_KEY` and sends `api_key` with it; base URLs follow the env vars.
- [ ] **Step 3: Write failing cache tests:** an entry expires at 10 minutes; the oldest entry goes when the 501st is added.
- [ ] **Step 4: Run** `pnpm vitest run src/lib/lookup`. Expected: FAIL, modules missing.
- [ ] **Step 5: Implement** the three files. Validate bodies with zod `safeParse` per record so one bad record does not drop the rest. Each source fetch uses `AbortSignal.any([signal, AbortSignal.timeout(3000)])`, logs failures with `console.error`, and requests at most 5 records (Open Library `fields=key,title,author_name,first_publish_year,isbn,cover_i&limit=5`).
- [ ] **Step 6: Run** `pnpm vitest run src/lib/lookup`. Expected: PASS.
- [ ] **Step 7: Commit** `feat: catalog sources for the add lookup` and push.

### Task 2: Ranking and fanfic through Gemini

**Files:**

- Create: `src/lib/lookup/rank.ts`, `src/lib/lookup/gemini.ts`
- Modify: `package.json` and `pnpm-lock.yaml` (`pnpm add @google/genai`)
- Test: `src/lib/lookup/rank.test.ts`, `src/lib/lookup/gemini.test.ts`

**Interfaces:**

- Consumes: `Candidate`, `Kind` (`src/lib/kinds.ts`, `parseKind`).
- Produces:

```ts
export interface Ranked {
  id: string
  kind?: string
}
export function fallbackOrder(
  query: string,
  candidates: Candidate[]
): Candidate[]
export function applyRanking(
  candidates: Candidate[],
  ranking: Ranked[]
): Candidate[]
export const LOOKUP_MODEL: string
export interface Gemini {
  rank(
    query: string,
    candidates: Candidate[],
    signal: AbortSignal
  ): Promise<Ranked[]>
  findFanfic(query: string, signal: AbortSignal): Promise<Candidate[]>
}
export function parseFanfic(body: unknown): Candidate[]
export function geminiFromEnv(env?: NodeJS.ProcessEnv): Gemini | null
```

- [ ] **Step 1: Write failing tests for `fallbackOrder`:** comparing lower-cased titles with punctuation removed, exact matches come first, then titles starting with the query, then the rest in input order; at most 5.
- [ ] **Step 2: Write failing tests for `applyRanking`:** keeps only known ids, in the given order, once each; sets `kind` only when `parseKind` accepts it; leaves every other field from the candidate; caps at 5; an empty result means the caller falls back.
- [ ] **Step 3: Write failing tests for `parseFanfic`:** keeps `https://archiveofourown.org/works/123`; turns `http://archiveofourown.org/works/123/chapters/9?view_adult=true#x` into `https://archiveofourown.org/works/123`; drops `https://archiveofourown.org/series/5`, `https://ao3.org/works/1` and `https://example.com/works/1`; gives kind `fanfic`, source `web`, id `web:123`, `wordCount` null, `isbn` and `doi` null, even when the body carries a word count or ISBN.
- [ ] **Step 4: Write a failing test that `geminiFromEnv({})` is null.**
- [ ] **Step 5: Run** `pnpm vitest run src/lib/lookup`. Expected: FAIL.
- [ ] **Step 6: Implement.** `geminiFromEnv` builds `new GoogleGenAI({ apiKey, httpOptions: { baseUrl } })`. `rank` sends the query and candidates (id, kind, title, creators, venue, fandom, year only) with `responseMimeType: "application/json"` and a `responseJsonSchema` for `{ ranking: { id, kind }[] }`. `findFanfic` uses `tools: [{ googleSearch: {} }]`, asks for AO3 works matching the query as JSON `{ works: { title, authors, fandom, url }[] }` and passes the parsed text to `parseFanfic`. If the model refuses a JSON schema together with a tool, ask for JSON in the prompt and parse the first JSON object in the text. Both pass `abortSignal`.
- [ ] **Step 7: Run** `pnpm vitest run src/lib/lookup`. Expected: PASS. Run `pnpm type-check`. Expected: no errors.
- [ ] **Step 8: Commit** `feat: gemini ranking and fanfic search for the add lookup` and push.

### Task 3: Lookup and the route

**Files:**

- Create: `src/lib/lookup/lookup.ts`, `src/app/add/lookup/route.ts`
- Modify: `src/lib/rate-limit.ts` (add `lookupLimiter`), `scripts/smoke.mjs` (signed-out `/add/lookup?q=dune` answers 401)
- Test: `src/lib/lookup/lookup.test.ts`, `src/lib/rate-limit.test.ts`

**Interfaces:**

- Consumes: Task 1 and Task 2 exports.
- Produces:

```ts
export type Mode = "catalog" | "fanfic"
export function normalizeQuery(raw: string | null): string | null // null when outside 3..300
export function isCached(mode: Mode, query: string, now?: number): boolean
export function suggest(
  mode: Mode,
  query: string,
  deps?: { sources?: Source[]; gemini?: Gemini | null; now?: number }
): Promise<Candidate[]>
export const lookupLimiter: FailureLimiter // in rate-limit.ts
```

- Route: `GET /add/lookup?q=<text>[&fanfic=1]` answers `{ suggestions: Candidate[] }` with `Cache-Control: private, no-store`; 401 `{ error: "Sign in first." }` without `currentReader()`; 400 `{ error: "Type at least 3 characters." }` for a bad query; 429 as in Global Constraints.

- [ ] **Step 1: Write failing tests for `suggest`** with stub sources and a stub `Gemini`: catalog mode merges all sources in `fallbackOrder`; a source returning `null` still lets the others through and the result is not cached; a second identical call (any case, extra spaces) hits the cache and calls no source; fanfic mode calls only `findFanfic`, returns `[]` with no Gemini or when it throws, and does not cache a throw.
- [ ] **Step 2: Write failing tests for `normalizeQuery`** (" du ne " gives "du ne"; 2 and 301 characters give null; null gives null) and for `lookupLimiter` (the 121st attempt in 10 minutes is refused, one after the window passes is allowed).
- [ ] **Step 3: Run** `pnpm vitest run src/lib/lookup src/lib/rate-limit.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** `lookup.ts` and the route. The route checks the reader, normalizes, then counts `lookupLimiter.attempt(String(reader.id))` only when `!isCached(...)`, then calls `suggest`. It passes `request.signal` through so a cancelled request stops its fetches.
- [ ] **Step 5: Run** the Step 3 command. Expected: PASS. Run `pnpm build && pnpm test:smoke`. Expected: smoke passes, including the new 401 check.
- [ ] **Step 6: Commit** `feat: lookup route for the add page` and push.

### Task 4: The add page

**Files:**

- Create: `src/components/WorkSearch.tsx`, `src/components/AddWork.tsx`, `e2e/catalogs.ts`, `e2e/add.spec.ts`
- Modify: `src/app/add/page.tsx`, `src/lib/work-form.ts`, `src/lib/format.ts`, `src/proxy.ts`, `scripts/smoke.mjs` (page CSP now has the covers host), `playwright.config.ts`, `e2e/helpers.ts`, `e2e/work.spec.ts`, `e2e/log.spec.ts`, `e2e/visibility.spec.ts`, `.env.example`, `README.md`
- Test: `src/lib/work-form.test.ts`, `src/lib/format.test.ts`, `e2e/add.spec.ts`

**Interfaces:**

- Consumes: `Candidate` (Task 1), the route (Task 3), `WorkForm`, `addWork`.
- Produces:

```ts
export function valuesOfCandidate(
  candidate: Candidate,
  finishedOn: string
): WorkValues // work-form.ts
export function localDay(date: Date): string // format.ts, YYYY-MM-DD in the runtime's time zone
// WorkSearch props: { onPick(candidate: Candidate): void; onManual(title: string): void }
// AddWork props: { action: WorkFormAction }
export async function openAddForm(page: Page): Promise<void> // e2e/helpers.ts
```

- [ ] **Step 1: Write failing unit tests:** `valuesOfCandidate` maps every field (numbers to strings, nulls to "", `doi` bare), sets `finishedOn` to the argument and `startedOn` to ""; `localDay(new Date(2026, 11, 3, 23, 30))` is `"2026-12-03"`.
- [ ] **Step 2: Run** `pnpm vitest run src/lib/work-form.test.ts src/lib/format.test.ts`. Expected: FAIL. Implement both functions. Expected: PASS.
- [ ] **Step 3: Build the fake catalog server** in `e2e/catalogs.ts`: a `node:http` server on `PLAYWRIGHT_CATALOG_PORT` (default 18090) answering `/search.json` (Open Library) and `/works` (Crossref) from fixtures keyed by query, with "slow" queries answering after 1.5 seconds. Start it as an auto worker fixture like `e2e/mail.ts`. Set `OPEN_LIBRARY_URL` and `CROSSREF_URL` to it in `playwright.config.ts` `webServer.env`.
- [ ] **Step 4: Write failing e2e tests** in `e2e/add.spec.ts`, signed in as Ada:
  - typing "the dispossessed" shows a suggestion with "Ursula K. Le Guin" and a Book badge; ArrowDown then Enter opens the form with Title, Author and ISBN filled, Finished equal to today and Started empty; Add to the log lands on `/works/<id>`.
  - typing a slow query, then a fast one, ends showing only the fast query's suggestions, also after the slow answer arrives.
  - "None of these" and "Fill it in yourself" open the empty form with the typed title and both dates empty.
  - Escape closes the list and keeps the text; a query with no fixture shows "No matches".
  - the input has `role="combobox"` with `aria-expanded` and `aria-activedescendant` following the highlighted option.
- [ ] **Step 5: Add `openAddForm`** (go to `/add`, click "Fill it in yourself") and use it in place of `page.goto("/add")` wherever the existing specs then fill the form (`e2e/helpers.ts:100`, `e2e/work.spec.ts:32,64,79`, `e2e/visibility.spec.ts:37`, `e2e/log.spec.ts:73,90,106`; the signed-out redirect at `:47` and the navigation check at `:187` keep `page.goto("/add")`). Their assertions stay as they are.
- [ ] **Step 6: Implement.** `AddWork` holds `{ step: "search" } | { step: "form"; initial: WorkValues }` and renders `WorkSearch` or `WorkForm` keyed by a counter so a new pick remounts it. `WorkSearch` fetches `/add/lookup?q=` 300ms after the last keystroke once there are 3 characters, and `&fanfic=1` 1 second after, appending fanfic results not already listed. It aborts the previous request of the same mode with an `AbortController`, ignores answers whose sequence number is older than the newest shown, keeps the previous list while loading, and shows a 429 or other error message in the list. Use daisyUI `menu`, `KindBadge`, and a 40px `<img alt="">` for covers. `page.tsx` keeps `requireReader("/add")` and renders `<AddWork action={addWork} />`. In `src/proxy.ts` the page policy's `img-src` becomes `'self' data: blob: https://covers.openlibrary.org`; the asset policy is unchanged.
- [ ] **Step 7: Document** the new env vars in `.env.example` (empty values for the keys) and in the README's "Using it" and "Deploying" sections, one line each.
- [ ] **Step 8: Run** `pnpm check`, `pnpm test`, `pnpm build`, `pnpm test:smoke`, `pnpm test:e2e`. Expected: all pass.
- [ ] **Step 9: Commit** `feat: suggest works as you type on the add page` and push. Open the PR with title `feat: suggest works as you type on the add page`.

### Task 5: Deployment PR in icco.me

**Files:** in a worktree of `icco/icco.me`: `mist/docker-compose.yml` and the files the `recommender` LiteLLM key touches (`grep -rn LITELLM_KEY_RECOMMENDER`).

- [ ] **Step 1:** Mirror the recommender key for reading: `GEMINI_API_KEY: ${LITELLM_KEY_READING:-}`, `GOOGLE_GEMINI_BASE_URL: http://litellm:4000`, and `LOOKUP_CONTACT` set to the site's own `reading@natdrop.com` mailbox on the `reading` service, plus whatever creates and exports the key. Look up current Vertex pricing for models with Google Search grounding and, if one is cheaper than `gemini-3.5-flash-lite` for this use, add it to `mist/litellm/config.yaml` and name it in the PR (Nat's note).
- [ ] **Step 2:** `yq -iP .` on edited YAML, commit `feat(mist): gemini key for the reading lookup`, push, open a PR with the icco/.github template. Do not merge it.
