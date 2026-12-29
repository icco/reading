# Project guidance

Next.js App Router, React, strict TypeScript, Tailwind CSS, and daisyUI.

- Use Node 26 and the pnpm version pinned in `package.json`.
- Routes live in `src/app/`; reusable components belong in `src/components/` and utilities in `src/lib/`.
- Prefer Server Components; add `"use client"` only for browser APIs or interactivity.
- Site identity and canonical origin live in `src/lib/site.ts`.
- Shared UI comes from `@icco/react-common` component subpaths. Configure navigation, footer features, and analytics in `src/lib/site.ts`; the root layout owns the main landmark.
- Package installs need `NODE_AUTH_TOKEN` with GitHub Packages read access; Docker accepts it via the `npm_token` BuildKit secret.
- Use two spaces, double quotes, and no semicolons; Prettier sorts Tailwind classes and ESLint sorts imports.
- Run `pnpm check`, `pnpm test`, `pnpm build`, `pnpm test:smoke`, and `pnpm test:e2e` before submitting changes. The tests empty the database at `DATABASE_URL`.
- Keep secrets server-side and out of git and Docker build arguments.
- Docker serves standalone output as a non-root user on port 8080.
- Commits and PR titles use Conventional Commits with lowercase subjects.
- Data lives in Postgres through Drizzle. The schema is `src/lib/db/schema.ts`; after changing it run `pnpm db:generate` and commit `drizzle/`. Migrations apply when the server starts.
- Modules in `src/lib/` take a `Db` and are tested with Vitest against a real database. Server Actions live in `actions.ts` beside their pages, start with `requireReader()` (sign-in, sign-up, confirming an email and resetting a password excepted), and validate with `src/lib/validation.ts`.
- A reader's log is private unless they made it public. Load a log through `getReaderPage`: it returns null when the viewer may not see it, and the page must answer 404 exactly as for a missing one.
- A note is private to its author unless its `notesPublic` is set. Read private notes only through `listOwnEntries`, `findOwnEntry` and `changeEntry`, and only for the reader's own log. Everyone else gets `listEntries`, whose `publicNotes` is empty for a private note.
- Every route under `src/app/api/` starts with `admit` from `src/lib/api.ts`, which accepts an API key and never the session cookie. JSON entries go through `parseEntryJson`, so they follow the forms' rules. Keep `docs/api.md` in step.
- A log entry is one row of `entries`: the title, its details, the dates and the notes. It has no page of its own: the log shows and edits it in place. The library functions take the reader's id and enforce that an entry is theirs.
- `readers.email` holds only a confirmed address, and a session counts only for a reader who has one. An address becomes a reader's only through `confirmEmail`, and a link is sent only through `sendConfirmation`. The link signs nobody in: every session starts from the password, so a mistyped address never opens a log to a stranger.
- The sign-in forms check a password only through `checkLogin` in `src/lib/login.ts`, which holds their limits and takes as long for an unknown address as for a wrong password.
- A password changes only through `updatePassword` and `resetPassword`, and a reset link is sent only through `sendPasswordReset`. The Forgot password action answers before it looks the address up: everything that depends on the address runs inside `after`, so the answer and its timing are the same for every address. A reset link signs nobody in either. `confirmEmail`, `updatePassword` and `resetPassword` each lock the reader's pending address link before anything else: keep that order in a new transaction on a reader's credentials, or two of them can deadlock.
- A reader's address is private to them. Show it only on their own Account page, and keep it out of errors, titles and logs.
- New names follow `src/lib/names.ts`. Names from before the rule keep working, so check the rule only when creating a reader, never when looking one up.
- Do not add a root `loading.tsx`: its Suspense boundary makes `notFound()` and `redirect()` answer 200.
- Tests use the readers Ada and Grace. A browser test that signs up or asks for a password reset sends its own `X-Forwarded-For`, because those limits count per client address and the specs share one server. A browser test that sends mail imports `test` from `e2e/mail.ts` and uses email addresses of its own, because the mail limits count per address too. The whole browser suite must send fewer than sixty messages, and a reset request counts as one whether or not its address has an account.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
