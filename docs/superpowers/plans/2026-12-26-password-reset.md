# Password reset: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reader who forgot their password resets it through a link mailed to their confirmed address, and the operator command `set-password` is removed.

**Architecture:** A reset link is a row in `password_tokens`, one per reader, holding the hash of its token. One library function, `sendPasswordReset`, is the only way a reset link leaves the site, and one, `resetPassword`, is the only way a link changes a password. The Forgot password action answers first and runs everything that depends on the address inside `after` from `next/server`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Drizzle on `postgres`, `nodemailer`, Vitest against a real Postgres and the in-process SMTP sink, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-password-reset-design.md`. It adds to `docs/superpowers/specs/2026-12-26-email-verification-design.md`.

## Global Constraints

- A reset link is single use, lasts one hour, and is stored as a SHA-256 hash. A reader has at most one: `password_tokens.reader_id` is unique.
- The message goes to the address stored on the account, never to the text that was typed.
- The Forgot password answer is `If that address belongs to an account, we sent a link to it. It works for one hour.` in every case. Before answering, the action only parses the address and counts the client.
- Limits: five requests an hour per client address. Each request counts against three an hour for the address typed and sixty an hour for the site whether or not the address has an account. Three an hour per reader counts when there is one.
- A reset removes the reader's reset link, their pending address links and all their sessions in one transaction with the new hash, and signs nobody in.
- A reset link also stops working when the reader changes their password on the Account page or confirms an address.
- The new password is 12 to 1000 characters, typed twice, with the messages sign-up uses.
- Subject: `Reset your password for Reading Log`. The message is plain text. Links are built from `site.url`.
- No password, address or raw mail or database error in a log line. Log error codes and the reader's id.
- Project rules in `AGENTS.md` hold. Add a function rather than change an existing signature.
- This repository is public: name no private repository and no internal host.
- A browser test that asks for a reset sends its own `X-Forwarded-For` and uses addresses of its own. Sends and reset requests in the whole browser suite stay under sixty.

## Review Focus

- A mail scanner or link preview opens the reset link before the reader does: loading `/reset?token=...` changes nothing and leaves the link usable. Test in Task 3.
- The address typed with other case or padding (`ADA@Example.com`): it finds the account, and the message goes to the stored address. Tests in Task 2 and Task 3.
- The link pressed twice, in one tab or two, or a second link asked for: one press changes the password, the other gets a plain answer, and only the newest link works. Tests in Task 1 and Task 3.
- The mail server slow or down: the page answers at once with the same words, and no link is left behind. Tests in Task 2 and Task 3.
- The reader is signed in elsewhere or has an address change pending when they reset: those sessions end and the pending link dies. Tests in Task 1 and Task 3.

---

### Task 1: Reset links in the database

**Files:**

- Create: `src/lib/tokens.ts`, `src/lib/password-tokens.ts`, `src/lib/password-tokens.test.ts`, `drizzle/0003_password_resets.sql` (generated)
- Modify: `src/lib/db/schema.ts`, `src/lib/email-tokens.ts`, `src/lib/readers.ts`, `src/lib/email-tokens.test.ts`, `src/lib/readers.test.ts`

**Interfaces:**

- Produces, in `src/lib/tokens.ts`: `newToken(): string` (32 random bytes, base64url), `digest(token: string): string` (SHA-256 hex), `usable(token: string): boolean` (not empty, at most 128 characters, no NUL). `email-tokens.ts` uses these in place of its own copies.
- Produces, in `src/lib/db/schema.ts`: `passwordTokens` for `password_tokens` with `id`, `readerId` (`reader_id`, not null, unique, cascade on reader delete), `tokenHash` (`token_hash`, not null, unique), `expiresAt`, `createdAt`.
- Produces, in `src/lib/password-tokens.ts`:
  - `PASSWORD_LINK_MINUTES = 60`
  - `createPasswordToken(db: Db, readerId: number, now = new Date()): Promise<string>`
  - `deletePasswordToken(db: Db, token: string): Promise<void>`
  - `findPasswordToken(db: Db, token: string, now = new Date()): Promise<Reader | null>`
  - `resetPassword(db: Db, token: string, passwordHash: string, now = new Date()): Promise<Reader | null>`
- Produces, in `src/lib/readers.ts`: `findReaderByEmail(db: Db, email: string): Promise<(Reader & { email: string }) | null>`.

- [ ] **Step 1: Write the failing tests.** In `src/lib/password-tokens.test.ts`, with `now` fixed and `later = now + 60 minutes`:
  - "is 43 characters and only its hash is stored": the row's `tokenHash` is the SHA-256 hex of the token and `expiresAt` is `later`.
  - "replaces the reader's earlier one": after two `createPasswordToken` calls the first is not found, the second is, and the table has one row.
  - "is one per reader even when two are made at once": `Promise.all` of two creates leaves one row, and exactly one of the two tokens is found.
  - "leaves another reader's link alone".
  - "is found with its reader, and not when unknown, empty, too long or an hour old": `findPasswordToken` gives `{ id, name: "Ada" }` at `now` and null at `later`.
  - "is withdrawn": `deletePasswordToken` removes it and ignores `""` and an unknown token.
  - "sets the password, and ends the link, the sessions and a pending address link": after `resetPassword(db, token, "new")` the result is `{ id, name: "Ada" }`, the stored hash is `"new"`, `password_tokens`, `sessions` and `email_tokens` have no row for Ada, and Grace's session, link and hash are untouched.
  - "works once": a second `resetPassword` with the same token is null and the hash stays `"new"`.
  - "lets one of two presses win": `Promise.all` of two `resetPassword` calls with hashes `"a"` and `"b"` gives one reader and one null, and the stored hash is the winner's.
  - "does nothing an hour later, or for an unknown, empty or too long token": null, hash unchanged.
  - "goes with the reader": `deleteReader` leaves no row.
- [ ] **Step 2: Add to the existing tests.**
  - `src/lib/readers.test.ts`: "lose their reset link when their password changes" (`updatePassword` removes Ada's reset link and keeps Grace's); "are found by their address whatever its case or padding" (`findReaderByEmail(db, " ADA@Example.com ")` is `{ id, name: "Ada", email: "ada@example.com" }`); "are not found by an address that is unknown, empty, or only waiting to be confirmed" (a reader with an `email_tokens` row for `mary@example.com` and no address is not found by it).
  - `src/lib/email-tokens.test.ts`: "confirming removes the reader's reset link", and another reader's stays.
- [ ] **Step 3: Run them.** `pnpm exec vitest run src/lib/password-tokens.test.ts src/lib/readers.test.ts src/lib/email-tokens.test.ts`. Expected: the new tests fail, the old ones pass.
- [ ] **Step 4: Implement.** Add the table and run `pnpm db:generate --name=password_resets`. `createPasswordToken` is one `INSERT ... ON CONFLICT (reader_id) DO UPDATE` of the hash, expiry and creation time. `resetPassword` runs one transaction: find the link's reader; lock that reader's `email_tokens` rows, the order `confirmEmail` and `updatePassword` lock in, so a reset that meets either waits for it; delete the row by hash where it has not expired, returning `reader_id`; stop with null when nothing was deleted; update the hash; delete the reader's `email_tokens` and `sessions`. `updatePassword` and `confirmEmail` delete the reader's `password_tokens` inside their transactions.
- [ ] **Step 5: Run** `pnpm test`. Expected: all pass.
- [ ] **Step 6: Commit** `feat: store reset links, one per reader, and reset a password with one`.

### Task 2: Sending the reset message

**Files:**

- Create: `src/lib/password-reset.ts`, `src/lib/password-reset.test.ts`
- Modify: `src/lib/rate-limit.ts`, `src/lib/rate-limit.test.ts`, `src/lib/mail.ts`, `src/lib/mail.test.ts`, `src/lib/confirmation.ts`, `src/lib/testing/smtp-sink.ts`

**Interfaces:**

- Consumes: `createPasswordToken`, `deletePasswordToken`, `findReaderByEmail` from Task 1.
- Produces, in `src/lib/rate-limit.ts`: `resetLimiter` (five an hour, keyed by client address), `allowMailTo(address: string, now = Date.now()): boolean` (counts the address and the site, refuses past either and then counts neither), `allowMailFor(readerId: number, now = Date.now()): boolean`. They share the counters `allowMail` uses.
- Produces, in `src/lib/mail.ts`: `errorCodes(error: unknown): string` (moved from `confirmation.ts`, which now imports it), `resetPath(token: string): string` (`/reset?token=...`), `resetMessage(name: string, token: string): { subject: string; text: string }`.
- Produces, in `src/lib/password-reset.ts`: `type ResetSent = "sent" | "none" | "off" | "limited" | "failed"` and `sendPasswordReset(db: Db, email: string, settings: MailSettings | null = mailSettings(), now = new Date()): Promise<ResetSent>`.
- Produces, in `src/lib/testing/smtp-sink.ts`: `Sink.delay(ms: number): void`. From then on the sink waits that long before it accepts a message; `0` turns it off.

- [ ] **Step 1: Write the failing tests.**
  - `src/lib/rate-limit.test.ts`, "the reset limits": "let five requests an hour through for a client"; "count a request against its address and the site, and a fourth to one address is refused whatever its case"; "share their counts with confirmation mail" (three `allowMailTo("a@example.com")` then `allowMail("A@example.com", 1)` is false, and three `allowMail` then `allowMailTo` is false); "count a refused request against nothing"; "refuse a fourth message for one reader".
  - `src/lib/mail.test.ts`, "the reset message": subject `Reset your password for Reading Log`; the text starts `Hello Ada,`, contains `https://reading.natwelch.com/reset?token=` followed by the token, `The link works for one hour.` and `your password stays as it is`.
  - `src/lib/password-reset.test.ts`, each test on a day of its own as in `confirmation.test.ts`:
    - "sends a link to the stored address, whatever case was typed": for Ada, `sendPasswordReset(db, " ADA@Example.com ", settings, now)` is `"sent"`, the message is to `ada@example.com`, and its token is found for Ada.
    - "sends nothing for an address without an account, or one only waiting to be confirmed": `"none"`, no row, `sink.count()` is 0.
    - "does nothing when mail is off": `"off"`, no row.
    - "counts a request against the address whether or not it has an account": three requests for `nobody@example.com` are `"none"` and then `allowMail("nobody@example.com", 99, ...)` is false; three for Ada are `"sent"`, the fourth is `"limited"`, `sink.count()` is 3 and the third link still works.
    - "reports a message that could not be sent, withdraws its link, and logs no address": with the sink refusing `ada@example.com` the result is `"failed"`, `password_tokens` is empty, and what `console.error` printed contains `reader ${ada.id}` and `550` and not the address.
- [ ] **Step 2: Run them.** `pnpm exec vitest run src/lib/rate-limit.test.ts src/lib/mail.test.ts src/lib/password-reset.test.ts`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** `sendPasswordReset` goes: off, `allowMailTo(email)`, `findReaderByEmail`, `allowMailFor(reader.id)`, make the link, send to `reader.email`. On a failed send it withdraws the link and logs `Could not send a password reset email for reader ${id}: ${errorCodes(error)}`. The message text:

  ```text
  Hello NAME,

  Choose a new password for your Reading Log account by opening this link:

  LINK

  The link works for one hour. If you did not ask for this, ignore this message and your password stays as it is.
  ```

- [ ] **Step 4: Run** `pnpm test`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: send the reset message, counted the same for every address`.

### Task 3: The pages

**Files:**

- Create: `src/app/login/forgot/page.tsx`, `src/app/login/forgot/actions.ts`, `src/app/reset/page.tsx`, `src/app/reset/actions.ts`, `e2e/reset.spec.ts`
- Modify: `src/lib/validation.ts`, `src/lib/validation.test.ts`, `src/app/login/page.tsx`, `src/app/account/page.tsx`, `src/app/signup/page.tsx`, `e2e/helpers.ts`, `scripts/smoke.mjs`, `README.md`, `AGENTS.md`

**Interfaces:**

- Consumes: `sendPasswordReset`, `resetLimiter`, `findPasswordToken`, `resetPassword`, `Sink.delay`.
- Produces, in `src/lib/validation.ts`: `parseNewPassword(form: FormData): Parsed<string>`, reading `password` and `repeat`. `parseSignUp` uses it for its password checks.
- Produces: `requestReset(state: FormState, form: FormData): Promise<FormState>` and `choosePassword(state: FormState, form: FormData): Promise<FormState>`.
- Produces, in `e2e/helpers.ts`: `addReader(name: string, password: string): Promise<void>`, which writes a reader with the confirmed address `<name>@example.com` and the site's own hash.

Copy, exact:

- Sign-in and Account pages: link `Forgot your password?` to `/login/forgot`. Sign-in at `/login?reset=1`: status `Your password is changed. Sign in.`
- `/login/forgot`: heading `Forgot password`, field `Email`, button `Send reset link`. Mail off: `Password reset is not available for now.` and no form. Past the client limit: `Too many requests from this address. Try again in an hour.`
- `/reset`: heading `Choose a new password`, the line `This sets a new password for NAME's reading log.`, fields `New password` and `New password again`, button `Change password`. Dead link: heading `This link no longer works` and a link `Ask for a new one` to `/login/forgot`. Pressed on a dead link: `This link no longer works. Ask for a new one.`
- Both pages carry `robots: noindex`; `/reset` also `referrer: no-referrer`.

- [ ] **Step 1: Write the failing tests.**
  - `src/lib/validation.test.ts`, "a new password": 12 characters typed twice passes; 11 gives `Use at least 12 characters.`; 1001 gives `Use at most 1000 characters.`; a different repeat gives `The two passwords do not match.`; a missing field fails.
  - `scripts/smoke.mjs`: `/login/forgot` answers 200 with `Password reset is not available for now` and no form in `main`; `/reset`, `/reset?token=nope` and `/reset?token=` answer 200 with `This link no longer works`, no form, `noindex` and `no-referrer`.
  - `e2e/reset.spec.ts`, each test from a client address of its own, with readers made by `addReader`:
    - "a reader who forgot their password resets it by email and signs in": from the sign-in page's link, typing the address in other letter case gives the answer above; the message has the subject, greets the reader by name and goes to the stored address; the link shows the heading and names the reader; after `Change password` the address is `/login?reset=1` with the status line and `Sign in` in the header; the old password is refused and the new one opens the log.
    - "an address without an account gets the same answer and no message": the same status text, and no row in `password_tokens`. A following request for a real address delivers exactly one more message.
    - "opening the link changes nothing, and it works once": a plain GET answers 200 and the old password still signs in; after the reset the link shows `This link no longer works` with `Ask for a new one`, and the button pressed in a tab left open answers `This link no longer works. Ask for a new one.`
    - "the new password must follow the rules, and the link survives a refusal": 11 characters and a mismatch are refused with the messages above, then a good one goes through.
    - "a link stops working after one hour": with `expires_at` moved into the past the page shows the dead heading.
    - "a second link replaces the first".
    - "a reset ends the reader's sessions and a pending address link": a signed-in browser is sent to sign in afterwards, and the address link shows `This link no longer works`.
    - "the page answers at once while the mail server is slow, and the message still arrives": with `mail.delay(3000)` the status line shows within 1500 ms, and `mail.next(address, 10_000)` resolves.
    - "a sixth request in an hour from one client is refused": the sixth shows the limit line and a malformed address before it counted against nothing.
    - "the page works the same for a signed-in reader, and the Account page links to it".
    - "a reader locked out by wrong guesses signs in at once after a reset": five wrong passwords give `Too many attempts. Try again in a few minutes.`, and after the reset the new password signs in from the same client.
- [ ] **Step 2: Run them.** `pnpm exec vitest run src/lib/validation.test.ts`, `pnpm build && pnpm test:smoke`, `pnpm exec playwright test e2e/reset.spec.ts`. Expected: the new checks fail.
- [ ] **Step 3: Implement.**
  - `requestReset`: mail off returns the closed line as an error. Then `parseEmailField`, then `resetLimiter.attempt(clientAddress(...))`, then `after(() => sendPasswordReset(...))` with a catch that logs `A password reset request failed: ${errorCodes(error)}`, then the answer as `message`. A malformed address does not count against the client, as at sign-up.
  - `choosePassword`: token from the hidden field, `parseNewPassword`, then `findPasswordToken` before the slow hash so a made-up token costs nothing, then `resetPassword`. Null at either point returns the dead-link error. On success clear `loginLimiter` for `${clientAddress}|${reader.name.toLowerCase()}`, end the browser's own session, whoever it belongs to, and redirect to `/login?reset=1`. It starts no session.
  - The Forgot password page does not redirect a signed-in reader.
  - Sign-up's password hint loses its sentence about reset.
  - README: the Readers section describes Forgot password in place of "There is no password reset by email". Deploying gains the reset limit of five requests per client an hour.
  - AGENTS.md: the Server Actions rule excepts resetting a password too; a password changes only through `updatePassword` and `resetPassword`, and a reset link is sent only through `sendPasswordReset`; the browser-test rule covers reset requests and their client address.
- [ ] **Step 4: Run** `pnpm check && pnpm test && pnpm build && pnpm test:smoke && pnpm test:e2e`. Expected: all pass.
- [ ] **Step 5: Commit** `feat: add the forgot password and reset pages`.

### Task 4: Remove set-password

**Files:**

- Delete: `scripts/set-password.ts`, `scripts/set-password.test.ts`
- Modify: `scripts/build-cli.mjs`, `scripts/smoke.mjs`, `e2e/helpers.ts`, `.github/workflows/ci.yml`, `README.md`, `AGENTS.md`

**Interfaces:**

- Consumes: `addReader` in `e2e/helpers.ts` from Task 3.

- [ ] **Step 1: Change the checks first.** `scripts/smoke.mjs` loads only `delete-reader`. `resetDatabase` in `e2e/helpers.ts` makes Ada and Grace with `addReader`.
- [ ] **Step 2: Remove** the script, its test and its entry in `scripts/build-cli.mjs`.
- [ ] **Step 3: CI.** The "Run the operator commands in the image" step makes its reader in the Postgres service container, `docker exec "${{ job.services.postgres.id }}" psql -U postgres -d reading_test -c "INSERT INTO readers (name, password_hash) VALUES ('Ada', 'unset')"`, then checks the 404 and runs `delete-reader.mjs` as before.
- [ ] **Step 4: Docs.** README loses the command, its container form and the line about setting an address by hand. AGENTS.md loses the operator exception: on the site and off it, an address becomes a reader's only through `confirmEmail`.
- [ ] **Step 5: Run** `grep -rn "set-password" --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=docs .` Expected: no output. Then `pnpm check && pnpm test && pnpm build && pnpm test:smoke && pnpm test:e2e`. Expected: all pass.
- [ ] **Step 6: Commit** `feat!: remove the set-password command`.
