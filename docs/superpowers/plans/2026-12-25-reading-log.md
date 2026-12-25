# Reading Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the template into a shared reading log for books, papers and fanfic, grouped by year, with notes only signed-in readers see.

**Architecture:** Server Components read through small library modules that take a Drizzle `Db`; Server Actions validate with zod, check the signed-in reader, and call the same modules. Migrations are generated SQL applied in `instrumentation.ts` at startup. Sign-in is a hashed session token in a cookie, backed by a `sessions` table.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind and daisyUI, `postgres` 4, `drizzle-orm` 0.45 with `drizzle-kit` 0.31, zod 4, `react-markdown` 10, Vitest 5, Playwright 1.66, Node 26 `node:crypto` Argon2id.

**Spec:** `docs/superpowers/specs/2026-12-25-reading-log-design.md`

## Global Constraints

- Node 26, pnpm as pinned in `package.json`, two spaces, double quotes, no semicolons. `pnpm check`, `pnpm build` and `pnpm test:smoke` stay green.
- Kinds are exactly `book`, `paper`, `fanfic`. Dates are `YYYY-MM-DD` strings end to end, never `Date` objects.
- Passwords are at least 12 characters. Sessions last 90 days. Sign-in allows 5 failures per name and address in 15 minutes.
- Notes are read only through `listNotes`, which takes the signed-in `Reader`.
- Every Server Action starts with `requireReader()`, except sign-in.
- Tests use the readers Ada and Grace. Tests fail, not skip, without `DATABASE_URL`.
- No private repository or host names anywhere in this repository.

## Review Focus

- Unknown ids and filters: `/works/abc`, `/works/999999`, `?kind=zine`, `?reader=nobody` give a 404 or an empty list, never a 500. Tests in Tasks 4 and 8.
- Markup in text: a note or title containing `<script>` renders as text, and a `javascript:` link is rejected. Tests in Tasks 4 and 9.
- Dates: `2026-02-30` is rejected, a finish before the start is rejected, and `2025-12-31` lands in 2025 whatever the server time zone. Tests in Task 4.
- Someone else's rows: a reader changing or deleting another reader's reading or note changes nothing. Tests in Tasks 4 and 5.
- Bad sessions: an expired, unknown or garbage cookie means signed out, not an error. Tests in Tasks 3 and 6.

---

### Task 1: Schema, migrations and database client

**Files:**

- Create: `src/lib/db/schema.ts`, `src/lib/db/client.ts`, `src/lib/db/testing.ts`, `src/lib/db/client.test.ts`, `src/instrumentation.ts`, `drizzle.config.ts`, `drizzle/` (generated), `vitest.config.ts`, `vitest.setup.ts`, `.env.example`
- Modify: `package.json` (name `reading`, description, repository, scripts `test`, `db:generate`), `scripts/start.mjs` (copy `drizzle/` into `.next/standalone`), `Dockerfile` (copy `drizzle/`), `next.config.ts` (`serverExternalPackages: ["postgres"]`), `.github/workflows/ci.yml` (postgres:18-alpine service, `DATABASE_URL`, `pnpm test`)

**Interfaces:**

- Produces: tables `readers(id, name, password_hash, created_at)` with a unique index on `lower(name)`; `sessions(id, token_hash unique, reader_id, expires_at, created_at)`; `works(id, kind work_kind, title, creators, url, isbn, venue, doi, fandom, word_count, created_at)`; `readings(id, work_id, reader_id, started_on date, finished_on date, created_at)`; `notes(id, reading_id, body, created_at)`. Ids are identity integers. `sessions`, `readings` and `notes` cascade from their parents; `readings.reader_id` does not cascade.
- Produces: `type Db`, `getDb(): Db` (throws without `DATABASE_URL`), `migrate(db: Db): Promise<void>` reading `<cwd>/drizzle`; `testing.ts` exports `testDb(): Db`, `resetDb(db): Promise<void>` (truncates every table, restarts identities), `addReader(db, name, password?): Promise<Reader>`.
- Produces: `register()` in `instrumentation.ts` migrates on the Node runtime, and on failure logs the error and exits with status 1.

- [ ] Write `client.test.ts`: `migrate` twice does not throw; inserting readers `Ada` and `ada` fails on the second; deleting a work removes its readings and notes; deleting a reader with readings fails.
- [ ] Run `pnpm test` and see it fail for the missing modules.
- [ ] Add dependencies, schema, `drizzle.config.ts`, run `pnpm db:generate`, write the client, testing helpers, Vitest config (`fileParallelism: false`, `globalSetup` that migrates once) and `instrumentation.ts`.
- [ ] Run `pnpm test`, `pnpm check`, `pnpm build` (without `DATABASE_URL`) and `pnpm test:smoke` (with it). All pass.
- [ ] Commit.

### Task 2: Passwords and the set-password command

**Files:**

- Create: `src/lib/password.ts`, `src/lib/password.test.ts`, `scripts/set-password.ts`, `scripts/set-password.test.ts`
- Modify: `tsconfig.json` (`allowImportingTsExtensions`), `scripts/start.mjs` and `Dockerfile` (copy `scripts/set-password.ts` and `src/lib/password.ts`), `scripts/smoke.mjs` (assert `.next/standalone/node_modules/postgres/package.json` exists)

**Interfaces:**

- Produces: `MIN_PASSWORD_LENGTH = 12`; `hashPassword(password: string): Promise<string>` returning `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>` with unpadded base64 and a 16-byte random salt; `verifyPassword(password: string, stored: string): Promise<boolean>`, false for any malformed value. `password.ts` imports only `node:crypto`.
- Produces: `node scripts/set-password.ts <name>` reads the password from standard input (one line), creates the reader or replaces its hash, deletes that reader's sessions, prints `Created <name>` or `Updated <name>`. Exits 1 with a message for a missing name, a password under 12 characters, or no `DATABASE_URL`. It uses `postgres` directly, not Drizzle.

- [ ] Write `password.test.ts`: the hash matches the format; the same password hashes to two different strings; `verifyPassword` is true for the right password, false for a wrong one, false for `""`, `"nope"` and a truncated hash.
- [ ] Write `set-password.test.ts` (spawns the script): creates Ada and her hash verifies; a second run prints `Updated Ada`, the new password verifies, and her sessions are gone; `ADA` updates the same row; an 11-character password exits 1 and leaves the row alone.
- [ ] See both fail, implement, see both pass.
- [ ] Commit.

### Task 3: Readers, sessions and the sign-in limiter

**Files:**

- Create: `src/lib/readers.ts`, `src/lib/sessions.ts`, `src/lib/rate-limit.ts` and a `.test.ts` beside each

**Interfaces:**

- Produces: `interface Reader { id: number; name: string }`; `findReaderByName(db, name): Promise<(Reader & { passwordHash: string }) | null>` (trimmed, case-insensitive); `listReaders(db): Promise<Reader[]>` by name; `updatePassword(db, readerId, passwordHash): Promise<void>`.
- Produces: `SESSION_DAYS = 90`; `createSession(db, readerId, now = new Date()): Promise<{ token: string; expiresAt: Date }>` (32 random bytes as base64url, stored as a SHA-256 hex digest, also deletes expired rows); `readerForToken(db, token, now = new Date()): Promise<Reader | null>`; `deleteSession(db, token): Promise<void>`; `deleteOtherSessions(db, readerId, keepToken): Promise<void>`.
- Produces: `class FailureLimiter { constructor(max = 5, windowMs = 900_000); isBlocked(key, now = Date.now()): boolean; recordFailure(key, now = Date.now()): void; reset(key): void }` and `loginLimiter`.

- [ ] Tests: the token is not stored in the clear; `readerForToken` returns the reader, and null for an unknown token, `""`, a 5000-character string, and a session one millisecond past expiry; `deleteOtherSessions` keeps only the given one; the limiter blocks on the 5th failure, unblocks after 15 minutes, and `reset` clears it; keys are independent.
- [ ] See them fail, implement, see them pass. Commit.

### Task 4: Works and readings

**Files:**

- Create: `src/lib/validation.ts`, `src/lib/works.ts`, `src/lib/years.ts`, `src/lib/format.ts` and a `.test.ts` beside each

**Interfaces:**

- Produces: `KINDS = ["book", "paper", "fanfic"] as const`, `type Kind`, `parseKind(value: unknown): Kind | null`, `parseId(value: unknown): number | null` (positive integers that fit Postgres `integer`).
- Produces: `interface WorkInput { kind: Kind; title: string; creators: string; url: string | null; isbn: string | null; venue: string | null; doi: string | null; fandom: string | null; wordCount: number | null }`, `interface ReadingDates { startedOn: string | null; finishedOn: string | null }`.
- Produces: `parseWork(form: FormData)`, `parseDates(form: FormData)`, `parseNote(form: FormData)`, each returning `{ ok: true; value } | { ok: false; error: string }`. Title 1 to 500 characters, author up to 500, link up to 2000 and `http:` or `https:` only, ISBN, venue, DOI and fandom up to 200, word count an integer from 0 to 100000000, note 1 to 20000 characters. Empty optional fields become null. Fields of another kind are dropped.
- Produces: `interface LogRow { readingId: number; workId: number; kind: Kind; title: string; creators: string; reader: string; startedOn: string | null; finishedOn: string | null }`; `listLog(db, filter?: { reader?: string; kind?: Kind }): Promise<LogRow[]>` ordered by finish date descending with unfinished first, then reading id descending.
- Produces: `addWorkWithReading(db, readerId, work, dates): Promise<{ workId: number; created: boolean }>`; `interface WorkDetail extends WorkInput { id: number; readings: { id: number; readerId: number; reader: string; startedOn: string | null; finishedOn: string | null }[] }`; `getWork(db, id): Promise<WorkDetail | null>`; `updateWork(db, id, work): Promise<boolean>`; `addReading(db, readerId, workId, dates): Promise<number | null>`; `updateReading(db, readerId, readingId, dates): Promise<boolean>`; `deleteReading(db, readerId, readingId): Promise<{ workId: number; workDeleted: boolean } | null>`.
- Produces: `groupByYear<T extends { finishedOn: string | null }>(rows: T[]): { current: T[]; years: { year: number; rows: T[] }[] }` keeping input order; `formatDay("2026-12-03") === "Dec 3"`, `formatDate("2026-12-03") === "Dec 3, 2026"`.

- [ ] Tests for validation: the limits above at and past each bound; `javascript:alert(1)` and `ftp://x` rejected; `2026-02-30`, `2026-13-01` and `12/03/2026` rejected; a finish before the start rejected, equal dates accepted; a paper's `fandom` dropped; `parseKind("zine")` and `parseId("abc")`, `"0"`, `"1.5"`, `"99999999999"` are null.
- [ ] Tests for works: adding `The Dispossessed` by `Ursula K. Le Guin` twice, the second as `the dispossessed` from Grace, gives one work with two readings and `created: false`; the same title as a paper is a new work; `listLog` order and both filters, with `reader: "nobody"` giving `[]`; `updateReading` and `deleteReading` by the other reader return false and null and change nothing; deleting the last reading deletes the work, deleting one of two does not; `addReading` to work `999999` is null.
- [ ] Tests for years: readings finished `2026-01-01`, `2025-12-31` and unfinished give `current` of one, then years `2026` and `2025`.
- [ ] See them fail, implement, see them pass. Commit.

### Task 5: Notes

**Files:**

- Create: `src/lib/notes.ts`, `src/lib/notes.test.ts`

**Interfaces:**

- Consumes: `Reader`, `Db`, works from Task 4.
- Produces: `interface Note { id: number; readingId: number; body: string; createdAt: Date }`; `listNotes(db, viewer: Reader, workId): Promise<Note[]>` oldest first; `addNote(db, readerId, readingId, body): Promise<number | null>` (null unless the reading is the reader's own); `updateNote(db, readerId, noteId, body): Promise<boolean>`; `deleteNote(db, readerId, noteId): Promise<boolean>`.

- [ ] Tests: Ada adds a note to her reading and both readers list it; Grace adding to Ada's reading returns null; Grace updating or deleting Ada's note returns false and the body is unchanged; deleting the reading deletes its notes.
- [ ] See them fail, implement, see them pass. Commit.

### Task 6: Sign-in, account and site identity

**Files:**

- Create: `src/lib/auth.ts`, `src/app/login/page.tsx`, `src/app/login/actions.ts`, `src/app/account/page.tsx`, `src/app/account/actions.ts`, `src/components/ActionForm.tsx`, `src/components/SubmitButton.tsx`, `playwright.config.ts`, `e2e/global-setup.ts`, `e2e/helpers.ts`, `e2e/auth.spec.ts`
- Modify: `src/lib/site.ts`, `src/components/Header.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `package.json` (`test:e2e`), `.gitignore`, `.github/workflows/ci.yml` (install Chromium, `pnpm test:e2e`)

**Interfaces:**

- Produces: `SESSION_COOKIE = "reading_session"`; `currentReader(): Promise<Reader | null>` (cached per request); `requireReader(next?: string): Promise<Reader>` redirecting to `/login?next=<path>`; `startSession(readerId): Promise<void>`; `endSession(): Promise<void>`; `safeNext(value: unknown): string` returning `/` unless the value starts with one `/` and has no backslash.
- Produces: `interface FormState { error?: string; message?: string }`; `<ActionForm action className>` wrapping `useActionState` and announcing `error` and `message`; `<SubmitButton>`.
- Produces: actions `signIn(state, form)`, `signOut()`, `changePassword(state, form)`. Messages: `That name and password do not match.`, `Too many attempts. Try again in a few minutes.`, `Your current password is wrong.`, `Use at least 12 characters.`, `Password changed.`
- Produces: the header shows `Sign in` when signed out, `Add` and `Account` when signed in. Site name `Nat and Mel's Reading Log`. One 800px column, Avenir Next, `#265c83` links.
- Produces: `e2e/global-setup.ts` truncates every table and creates Ada and Grace by running `.next/standalone/scripts/set-password.ts`; `e2e/helpers.ts` exports `signIn(page, name)` and the two passwords. Playwright runs `pnpm start` on port 18081 and honors `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

- [ ] Write `auth.spec.ts`: `/account` signed out lands on `/login?next=%2Faccount`; a wrong password shows the mismatch message; signing in returns to `/account` and the header shows `Add`; a cookie of `garbage` renders the signed-out home page; changing the password signs in with the new one and not the old; signing out shows `Sign in`; `/login?next=//example.com` ends on `/`.
- [ ] See it fail, implement, see it pass with `pnpm build && pnpm test:e2e`. `pnpm test:smoke` still passes. Commit.

### Task 7: Home page and adding works

**Files:**

- Create: `src/app/add/page.tsx`, `src/app/works/actions.ts`, `src/components/WorkForm.tsx`, `src/components/DateFields.tsx`, `src/components/LogList.tsx`, `src/components/Filters.tsx`, `src/components/KindBadge.tsx`, `e2e/log.spec.ts`
- Modify: `src/app/page.tsx`

**Interfaces:**

- Consumes: Tasks 4 and 6.
- Produces: action `addWork(state, form)` redirecting to `/works/<id>`; `<WorkForm action initial submitLabel withDates>` (client) that shows only the chosen kind's fields and keeps entered values after an error; home page with `h1` `Reading log`, a `Reading now` section, an `h2` per year, filter links, and `Nothing here yet.` when empty.

- [ ] Write `log.spec.ts`: signed out, `/add` lands on sign-in; Ada adds a book finished `2026-03-05`, a paper with no finish date and a fic finished `2025-12-31`; the home page lists the paper under `Reading now`, then `2026` before `2025`, each row with `Ada`; `?kind=paper` shows only the paper and `?kind=zine` shows everything; `?reader=grace` shows `Nothing here yet.`; submitting a title of spaces shows an error and keeps the author field.
- [ ] See it fail, implement, see it pass. Commit.

### Task 8: Work page, readings and editing

**Files:**

- Create: `src/app/works/[id]/page.tsx`, `src/app/works/[id]/edit/page.tsx`, `src/components/ReadingItem.tsx`, `e2e/work.spec.ts`
- Modify: `src/app/works/actions.ts`

**Interfaces:**

- Produces: actions `addReading`, `updateReading`, `deleteReading` (to `/` when the work is gone), `updateWork`. The public page shows title, author, kind, link, kind fields and each reading. Signed in it adds a form to log a reading, and edit and delete controls on the reader's own readings only.

- [ ] Write `work.spec.ts`: `/works/abc` and `/works/999999` are 404s; signed out, the page shows the details and no forms; Grace logs her own reading and both names show; Grace sees no edit control on Ada's reading; Ada edits her finish date to `2025-06-01` and the row moves to 2025; Grace renames the work; Ada deletes her reading and the work stays; Grace deletes hers and lands on the home page without it; a title of `<script>alert(1)</script>` shows as text.
- [ ] See it fail, implement, see it pass. Commit.

### Task 9: Notes on the work page

**Files:**

- Create: `src/components/Markdown.tsx`, `src/components/NoteItem.tsx`, `e2e/notes.spec.ts`
- Modify: `src/app/works/[id]/page.tsx`, `src/app/works/actions.ts`, `package.json` (`react-markdown`)

**Interfaces:**

- Consumes: Task 5.
- Produces: actions `addNote`, `updateNote`, `deleteNote`; notes rendered from Markdown under their reading, with edit and delete on the reader's own.

- [ ] Write `notes.spec.ts`: Ada adds `**Anarres** is cold` and it renders bold; Grace sees it and has no edit control; signed out, the page and its raw HTML do not contain `Anarres`; a note of `<script>window.pwned = 1</script>` leaves `window.pwned` undefined; Ada edits then deletes her note.
- [ ] See it fail, implement, see it pass. Commit.

### Task 10: Documentation

**Files:**

- Modify: `README.md`, `AGENTS.md`

- [ ] Rewrite `README.md`: what it is, run it locally, create readers with `set-password`, the checks, the environment (`DATABASE_URL`), the image.
- [ ] Add to `AGENTS.md`: where the schema lives and `pnpm db:generate`, the notes rule, the test commands.
- [ ] Run `pnpm check`, `pnpm test`, `pnpm build`, `pnpm test:smoke`, `pnpm test:e2e`. Commit.
