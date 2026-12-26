# Email verification: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every account has an email address its reader confirmed through a link sent by SMTP, and a reader cannot sign in until they have one.

**Architecture:** `readers.email` holds only a confirmed address, so "confirmed" is "has an address", and a session resolves only for such a reader. An address waiting for confirmation lives in `email_tokens` beside the hash of its link. One library function, `sendConfirmation`, checks the settings and the limits, makes the link and sends the message; sign-up, the sign-in email step and the Account page all call it, and the confirm page is the only place an address becomes confirmed.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Drizzle on `postgres`, zod, `nodemailer`, Vitest against a real Postgres and an in-process SMTP sink (`smtp-server`, `mailparser`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-email-verification-design.md`. It adds to `docs/superpowers/specs/2026-12-26-sign-up-design.md`.

## Changed after review

The steps below are updated where review changed what shipped:

- The link confirms the address and signs nobody in. Every session starts from the password.
- A message that could not be sent leaves no link behind, and its error is logged by its codes only.
- A new password, on the Account page or by `set-password`, removes the reader's links.
- The browser tests keep reader ids across resets and start the mail sink for every test.

## Global Constraints

- An address is at most 254 characters, checked for shape only, stored as typed and trimmed, and unique without regard to case.
- A link is single use, lasts 24 hours, and is stored as a SHA-256 hash like a session token. A new link for a reader removes their earlier ones.
- Limits, in memory: three messages to one address an hour, three messages for one reader an hour, sixty messages an hour for the whole site. The sign-up limit of five attempts per client address an hour stays and is counted first.
- An address appears only on its reader's own Account page and in the message sent to it. Never in another page, a title, an error shown to someone else, or a log line.
- The sign-up form behaves the same whether or not an address already has an account.
- Links are built from `site.url` in `src/lib/site.ts`, never from the request.
- Settings: `SMTP_HOST`, `SMTP_PORT` (587 when unset), `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `SMTP_REQUIRE_TLS` (on unless exactly `false`). Mail is configured when `SMTP_HOST` and `EMAIL_FROM` are set. Without it the site still starts.
- Subject: `Confirm your email for Reading Log`. The message is plain text.
- Project rules in `AGENTS.md` hold. Per the owner's rule, add a function rather than change an existing signature.
- This repository is public: name no private repository and no internal host in code, docs, commits or the PR.
- Each browser test that sends mail uses addresses of its own, because the limits count per address and the specs share one server. The whole browser suite must send fewer than sixty messages.

## Review Focus

- A mail scanner or link preview opens the link before the reader does: loading `/confirm?token=...` confirms nothing and leaves the link usable. Test in Task 3.
- One address typed with other letter case or padding (`ADA@Example.com `): it is the same address, so a second account cannot confirm it. Tests in Task 1 and Task 3.
- An address carrying a line break, a comma or a second address (`ada@example.com\nBcc: eve@example.com`): refused before it can reach a mail header. Test in Task 1.
- The mail server is down or offers no STARTTLS: the form answers with a plain error within the timeout, the new name is free again, and nothing is sent in the clear. Tests in Task 2 and Task 3.
- The button pressed twice, or two accounts confirming one address at the same moment: exactly one confirmation wins and the other gets the plain "no longer works" or "already belongs" answer, never an error page. Tests in Task 1 and Task 3.

---

### Task 1: Addresses, links and the operator command

**Files:**

- Modify: `src/lib/db/schema.ts`, `src/lib/sessions.ts`, `src/lib/readers.ts`, `src/lib/validation.ts`, `src/lib/db/testing.ts`, `scripts/set-password.ts`, `e2e/helpers.ts`
- Create: `drizzle/0002_emails.sql` (with `pnpm db:generate --name emails`), `src/lib/email-address.ts`, `src/lib/email-tokens.ts`
- Test: `src/lib/email-address.test.ts`, `src/lib/email-tokens.test.ts`, `src/lib/sessions.test.ts`, `src/lib/readers.test.ts`, `src/lib/validation.test.ts`, `src/lib/db/migration.test.ts`, `scripts/set-password.test.ts`

**Interfaces:**

- Produces, in `src/lib/email-address.ts` (no imports, because the operator command loads it with plain Node):
  - `MAX_EMAIL_LENGTH = 254`
  - `EMAIL_RULE = "Enter an email address, such as ada@example.com."`
  - `parseEmailAddress(value: unknown): string | null`, the trimmed address or null.
- Produces, in `src/lib/email-tokens.ts`:
  - `EMAIL_LINK_HOURS = 24`
  - `createEmailToken(db: Db, readerId: number, email: string, now = new Date()): Promise<string>`
  - `findEmailToken(db: Db, token: string, now = new Date()): Promise<{ readerId: number; name: string; email: string } | null>`
  - `confirmEmail(db: Db, token: string, now = new Date()): Promise<{ ok: true; reader: Reader } | { ok: false; reason: "invalid" | "taken" }>`
  - `releaseStaleName(db: Db, name: string, now = new Date()): Promise<boolean>`
- Produces, in `src/lib/readers.ts`: `findReaderEmail(db: Db, readerId: number): Promise<string | null>`.
- Produces, in `src/lib/validation.ts`: `parseEmailField(form: FormData, field = "email"): Parsed<string>`, whose error is `EMAIL_RULE`.
- Produces, in `src/lib/db/testing.ts`: `addReader` now gives the reader the address `<name in lower case>@example.com`; `addUnconfirmedReader(db: Db, name: string, passwordHash = "unset")` gives none.
- Schema: `readers.email` text, nullable, with the unique index `readers_email_lower_idx` on `lower(email)`. Table `email_tokens`: `id`, `reader_id` (references `readers.id`, on delete cascade, indexed), `email` text not null, `token_hash` text not null unique, `expires_at` timestamptz not null, `created_at`.
- Command: `set-password NAME [EMAIL]`.

- [ ] **Step 1: Write the failing tests for the address rule** in `src/lib/email-address.test.ts`

```ts
it("takes an address as typed, without its padding", () => {
  expect(parseEmailAddress("  Ada@Example.com ")).toBe("Ada@Example.com")
})
it.each([
  "",
  "ada",
  "ada@",
  "@example.com",
  "ada@example",
  "a b@example.com",
  "ada@exa mple.com",
  "ada@example.com, eve@example.com",
  "ada@example.com\nBcc: eve@example.com",
  "ada@example.com\u0000",
  "<ada@example.com>",
  `${"a".repeat(243)}@example.com`,
])("refuses %j", (value) => {
  expect(parseEmailAddress(value)).toBeNull()
})
it("refuses what is not text", () => {
  expect(parseEmailAddress(null)).toBeNull()
  expect(parseEmailAddress(new File([], "a"))).toBeNull()
})
it("takes the longest address", () => {
  expect(parseEmailAddress(`${"a".repeat(242)}@example.com`)).toHaveLength(254)
})
```

- [ ] **Step 2: Run** `pnpm exec vitest run src/lib/email-address.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/lib/email-address.ts`.** One local part, one `@`, a domain with a dot, and no whitespace, control character, comma, semicolon, angle bracket or quote anywhere.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Change the schema and generate the migration.** Run `pnpm db:generate --name emails`. The generated file needs no statement added by hand.
- [ ] **Step 6: Write the failing tests for links** in `src/lib/email-tokens.test.ts`, with `addUnconfirmedReader` for a reader without an address. Each `it` below is one test:
  - "a link is 43 characters and only its hash is stored": the row's `token_hash` is the SHA-256 hex of the token and `expires_at` is 24 hours after `now`.
  - "a new link replaces the reader's earlier one": `findEmailToken(first)` is null, `findEmailToken(second)` is `{ readerId, name: "Mary", email: "mary@example.com" }`.
  - "a link is not found when unknown, empty, longer than 128 characters, or 24 hours old": null for each, the last with `now` exactly 24 hours later.
  - "confirming sets the address and removes the reader's links": `{ ok: true, reader: { id, name: "Mary" } }`, `findReaderEmail` is `"mary@example.com"`, `email_tokens` is empty, and a second `confirmEmail` with the same token is `{ ok: false, reason: "invalid" }`.
  - "confirming replaces an address the reader already had": Ada (`ada@example.com`) confirms a link for `ada@example.org`.
  - "one address belongs to one account, whatever its case": Ada has `ada@example.com`; Mary's link for `ADA@Example.com` gives `{ ok: false, reason: "taken" }`, Mary still has no address, and Mary's link is still there.
  - "two accounts confirming one address at once: one wins": `Promise.all` of two `confirmEmail` calls gives one `ok: true` and one `reason: "taken"`, and neither rejects.
  - "a name is released when its sign-up was never confirmed": `releaseStaleName(db, "mary", later)` is true and the reader is gone, where `later` is past the link's expiry.
  - "a name is kept" (`it.each`): the link is still live; the reader has an address; the reader has no link at all; the reader has an expired link and owns a work. Each gives false and the reader remains.
  - "a reader's links go with the reader": after `deleteReader`, `email_tokens` is empty.
- [ ] **Step 7: Add to `src/lib/sessions.test.ts`:** "a session does not count for a reader without an address" (`readerForToken` is null for an unconfirmed reader's session, and is the reader once `confirmEmail` has run). Add to `src/lib/readers.test.ts`: "a reader's address is theirs to look up" (`findReaderEmail` is the address, and null for an unconfirmed reader and for an unknown id). Add to `src/lib/validation.test.ts`: `parseEmailField` gives `{ ok: true, value: "ada@example.com" }` for a padded address and `{ ok: false, error: EMAIL_RULE }` for `"ada"` and for a missing field. Add to `src/lib/db/migration.test.ts`: "a reader from before has no address".
- [ ] **Step 8: Run** `pnpm test`. Expected: the new tests FAIL, the rest PASS.
- [ ] **Step 9: Implement** `email-tokens.ts`, `findReaderEmail`, `parseEmailField`, the `readerForToken` condition and the two test helpers. `confirmEmail` runs in one transaction that locks the link's row; a unique violation on `readers_email_lower_idx` becomes `reason: "taken"` and is not thrown. `releaseStaleName` is one `DELETE` whose conditions are: the name matches without regard to case, `email` is null, the reader owns no work, has at least one link, and has none that is still live.
- [ ] **Step 10: Run** `pnpm test`. Expected: PASS.
- [ ] **Step 11: Write the failing tests for the command** in `scripts/set-password.test.ts`, and give every existing test that creates a reader an address:
  - "creating a reader needs an address": `set-password Mary` exits 1 with `Give an address to create a reader: set-password <name> <email>` before it reads a password, and creates nothing.
  - "creates a reader with a confirmed address": `set-password Mary mary@example.com` prints `Created Mary`, and the row's `email` is `mary@example.com`.
  - "replaces an address and removes the reader's links": for Ada with a pending link, `set-password Ada ada@example.org` prints `Updated Ada`, sets the address, and leaves no row in `email_tokens`.
  - "leaves the address alone without one": `set-password Ada` keeps `ada@example.com`.
  - "refuses a malformed address": exits 1 with `EMAIL_RULE`, nothing changed.
  - "refuses an address another reader has": exits 1 with `That address belongs to another reader. Nothing was changed.`, password unchanged.
- [ ] **Step 12: Implement the command,** and make `resetDatabase` in `e2e/helpers.ts` pass `<name in lower case>@example.com`. The usage text becomes `Usage: set-password <name> [email]`.
- [ ] **Step 13: Run** `pnpm test && pnpm check && pnpm build && pnpm test:e2e`. Expected: PASS, with the browser suite unchanged in count.
- [ ] **Step 14: Commit** `feat: store a confirmed address per reader and the links that confirm one`.

### Task 2: Sending the message

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml`, `src/lib/rate-limit.ts`, `.env.example`, `README.md`
- Create: `src/lib/mail.ts`, `src/lib/confirmation.ts`, `src/lib/testing/smtp-sink.ts`
- Test: `src/lib/mail.test.ts`, `src/lib/confirmation.test.ts`, `src/lib/rate-limit.test.ts`

**Interfaces:**

- Consumes: `createEmailToken`, `findEmailToken` (Task 1).
- Produces, in `src/lib/mail.ts`:
  - `interface MailSettings { host: string; port: number; user?: string; password?: string; from: string; requireTls: boolean }`
  - `mailSettings(env: NodeJS.ProcessEnv = process.env): MailSettings | null`
  - `transportOptions(settings: MailSettings)`, the object given to `nodemailer.createTransport`
  - `sendMail(settings: MailSettings, message: { to: string; subject: string; text: string }): Promise<void>`, which rejects when the message was not accepted
  - `confirmPath(token: string): string`, `/confirm?token=<token>`
  - `confirmationMessage(name: string, token: string): { subject: string; text: string }`
- Produces, in `src/lib/rate-limit.ts`: `allowMail(address: string, readerId: number, now = Date.now()): boolean`.
- Produces, in `src/lib/confirmation.ts`: `type Sent = "sent" | "off" | "limited" | "failed"` and `sendConfirmation(db: Db, reader: Reader, email: string, settings: MailSettings | null = mailSettings()): Promise<Sent>`.
- Produces, in `src/lib/testing/smtp-sink.ts`: `startSink(port = 0, options?: { startTls?: boolean }): Promise<Sink>` with `interface Sink { port: number; next(to: string, timeoutMs = 5000): Promise<Received>; count(): number; stop(): Promise<void>; start(): Promise<void> }` and `interface Received { to: string; from: string; subject: string; text: string }`. The sink listens on 127.0.0.1, needs no sign-in, and offers STARTTLS only when asked. `next` resolves with the oldest unread message to that address, whatever its case, and rejects after the timeout. `stop` closes the port and `start` opens the same one again.

- [ ] **Step 1: Add the packages.** `pnpm add nodemailer` and `pnpm add -D smtp-server mailparser`, plus the `@types` package for each that ships no types of its own. Check each with `pnpm view <name> types`.
- [ ] **Step 2: Write the failing tests** in `src/lib/mail.test.ts`:
  - "mail is off without a host or a sender": `mailSettings({})`, `mailSettings({ SMTP_HOST: "h" })` and `mailSettings({ EMAIL_FROM: "f" })` are null.
  - "settings come from the environment": `{ SMTP_HOST: "mail.example.com", EMAIL_FROM: "Reading Log <reading@example.com>" }` gives port 587 and `requireTls: true`; `SMTP_PORT: "2525"` gives 2525; `SMTP_REQUIRE_TLS: "false"` gives false and `"no"` gives true.
  - "the connection must upgrade unless told otherwise": `transportOptions` has `secure: false` and `requireTLS: true`, has `auth: { user, pass }` only when a user is set, and has `connectionTimeout: 10000`, `greetingTimeout: 10000` and `socketTimeout: 20000`.
  - "the message names the reader and carries the link": `confirmationMessage("Ada", "tok")` equals the copy below.
  - "a message reaches the server whole": through a sink, `to`, `from`, `subject` and `text` are what was sent, and the text holds the link for a 43 character token on one line.
  - "nothing is sent in the clear when the server cannot upgrade": with `requireTls: true` and a sink without STARTTLS, `sendMail` rejects and `sink.count()` is 0.
  - "a server that is not there is an error, not a hang": after `sink.stop()`, `sendMail` rejects within 15 seconds.

```ts
expect(confirmationMessage("Ada", "tok")).toEqual({
  subject: "Confirm your email for Reading Log",
  text: [
    "Hello Ada,",
    "",
    "Confirm this address for your Reading Log account by opening this link:",
    "",
    "https://reading.natwelch.com/confirm?token=tok",
    "",
    "The link works for 24 hours. If you did not ask for this, ignore this message and nothing will happen.",
    "",
  ].join("\n"),
})
```

- [ ] **Step 3: Write the failing tests** in `src/lib/rate-limit.test.ts` under "mail":
  - "a fourth message to one address in an hour is refused, whatever its case", and it is allowed again an hour after the first.
  - "a fourth message for one reader in an hour is refused", to four different addresses.
  - "the sixty-first message in an hour is refused", for sixty readers and addresses.
  - "a refused message counts against nothing": after an address is blocked, another reader's attempt to it is refused, and that reader can still send three elsewhere.
- [ ] **Step 4: Write the failing tests** in `src/lib/confirmation.test.ts`:
  - "sends a link that confirms the address it was sent to": the result is `"sent"`, and the token in the received link gives `{ readerId, name, email }` from `findEmailToken`.
  - "does nothing when mail is off": `"off"` with `null` settings, and `email_tokens` is empty.
  - "does nothing past a limit": the fourth call for one address is `"limited"`, the sink has three messages, and the third link still works.
  - "reports a message that could not be sent, without the address": with the sink stopped the result is `"failed"`, and no argument given to `console.error` contains the address.
- [ ] **Step 5: Run** `pnpm exec vitest run src/lib/mail.test.ts src/lib/confirmation.test.ts src/lib/rate-limit.test.ts`. Expected: FAIL.
- [ ] **Step 6: Implement** the sink, `mail.ts`, `allowMail` and `confirmation.ts`. `allowMail` checks all three limiters before it counts on any. `sendConfirmation` goes: off, limited, make the link, send. A transport is made for each message.
- [ ] **Step 7: Run** `pnpm test && pnpm check`. Expected: PASS.
- [ ] **Step 8: Document the settings** in the README's Deploying section and add them to `.env.example` with values for a local test server.
- [ ] **Step 9: Commit** `feat: send the confirmation message over smtp`.

### Task 3: Sign-up and the confirm page

**Files:**

- Modify: `src/app/signup/actions.ts`, `src/app/signup/page.tsx`, `playwright.config.ts`, `e2e/signup.spec.ts`, `scripts/smoke.mjs`, `AGENTS.md`, `README.md`
- Create: `src/app/signup/sent/page.tsx`, `src/app/confirm/page.tsx`, `src/app/confirm/actions.ts`, `e2e/mail.ts`

**Interfaces:**

- Consumes: `parseEmailField`, `releaseStaleName`, `findEmailToken`, `confirmEmail` (Task 1); `mailSettings`, `sendConfirmation`, `startSink` (Task 2).
- Produces, in `e2e/mail.ts`: `test`, Playwright's `test` extended with a worker-scoped `mail` fixture that is a `Sink` on port `PLAYWRIGHT_SMTP_PORT` or 18025, and `linkIn(text: string): string`, the path and query of the first link in a message. Specs that send mail import `test` from here.
- Produces: the server action `confirm(state: FormState, form: FormData): Promise<FormState>` in `src/app/confirm/actions.ts`.

- [ ] **Step 1: Point the test server at the sink.** In `playwright.config.ts` the web server gets `SMTP_HOST: "127.0.0.1"`, `SMTP_PORT`, `SMTP_REQUIRE_TLS: "false"` and `EMAIL_FROM: "Reading Log <reading@example.com>"`.
- [ ] **Step 2: Write the failing browser tests** in `e2e/signup.spec.ts`, and add the Email field to the existing ones. Each sends its own `X-Forwarded-For` and uses its own addresses:
  - "a visitor signs up, confirms their address, signs in and lands on their own private log": after the form the address is `/signup/sent`, the heading is "Check your email", the page does not contain the address, and the header shows "Sign in". The message's subject is the one above. Its link shows "Confirm your email" and a "Confirm my email" button; pressing it opens `/login?confirmed=1` with "Your email is confirmed. Sign in to open your log." and "Sign in" still in the header. Signing in with the password opens `/readers/mary` with "Account" in the header.
  - "opening the link confirms nothing": after `page.goto(link)` alone, the reader's `email` is null and pressing the button still works.
  - "a link works once": opening it again after confirming shows "This link no longer works" and a link to sign in.
  - "a link stops working after 24 hours": with `expires_at` moved into the past, the page shows "This link no longer works".
  - "an address that has an account looks like any other, until its link is confirmed": signing up as Mary with `ADA@example.com` ends on the same `/signup/sent` page; confirming shows "This address already belongs to another account. Sign in to that one instead.", the header still shows "Sign in", and Mary has no address.
  - "a fourth message to one address is refused, and its sign-up undone": the fourth sign-up with one address shows "Too many messages were sent. Try again in an hour." and leaves no reader with that name.
  - "when the mail server is down, sign-up says so and the name stays free": with the sink stopped the form shows "The confirmation email could not be sent. Try again later."; with it started again the same name signs up.
  - "the name of a sign-up that was never confirmed is free once its link has expired": a second sign-up as Mary, after the first link expired, ends on `/signup/sent`, and one reader is named Mary.
- [ ] **Step 3: Add to `scripts/smoke.mjs`,** which runs without mail settings: `/signup` answers 200, says "Sign-up is closed for now" and has no form; `/confirm` and `/confirm?token=nope` answer 200 with "This link no longer works" and `noindex`.
- [ ] **Step 4: Run** `pnpm build && pnpm test:smoke; pnpm test:e2e`. Expected: the new tests FAIL.
- [ ] **Step 5: Implement.**
  - `signUp`: the cheap checks (`parseSignUp`, then `parseEmailField`), mail off gives "Sign-up is closed for now.", then the sign-up limit, `releaseStaleName`, the name lookup, the hash, `createReader`, `sendConfirmation`. On `"sent"` redirect to `/signup/sent`. On anything else delete the reader and return the matching error. It no longer starts a session.
  - The sign-up page shows only "Sign-up is closed for now." when mail is off. Otherwise it adds an Email field (`type="email"`, `autoComplete="email"`) with the hint "We send one message to confirm it. Nobody else sees it."
  - `/signup/sent`: "Check your email", then "We sent a link to confirm your address. It works for 24 hours. If nothing arrives, sign in with your name and password to send it again."
  - `/confirm`: reads `token` with `findEmailToken`. Both states carry `robots: { index: false }` and `referrer: "no-referrer"`.
  - `confirm`: `confirmEmail`, then a redirect to `/account` for the reader who is signed in and to `/login?confirmed=1` for anyone else. It starts no session. `"taken"` and `"invalid"` return the errors quoted above.
- [ ] **Step 6: Run** `pnpm check && pnpm test && pnpm build && pnpm test:smoke && pnpm test:e2e`. Expected: PASS.
- [ ] **Step 7: Update `AGENTS.md` and the README.** `AGENTS.md`: the confirm action joins sign-in and sign-up as an exception to `requireReader()`; an address is private to its reader; a reader without an address has no session; browser tests that send mail import `test` from `e2e/mail.ts` and use addresses of their own. README: the Readers section describes the email step.
- [ ] **Step 8: Commit** `feat!: sign-up asks for an email and waits for it to be confirmed`.

### Task 4: The email step at sign-in

**Files:**

- Modify: `src/app/login/actions.ts`, `e2e/auth.spec.ts`
- Create: `src/app/login/email/page.tsx`

**Interfaces:**

- Consumes: `findReaderEmail`, `parseEmailField` (Task 1); `sendConfirmation` (Task 2); the `mail` fixture (Task 3).
- Produces: the server action `sendLink(state: FormState, form: FormData): Promise<FormState>` in `src/app/login/actions.ts`, and the page `/login/email`.

- [ ] **Step 1: Write the failing browser tests** in `e2e/auth.spec.ts`:
  - "a reader who has not confirmed is sent to the email step": after signing up, the right name and password open `/login/email`, which shows "Confirm your email to sign in" and fields for Name, Password and Email, and the header still shows "Sign in". A wrong password stays on `/login` with "That name and password do not match."
  - "the email step sends a fresh link, to a corrected address": posting the name, the password and a different address gives "Check your email for the link. It works for 24 hours."; the first link no longer works; the new one confirms the corrected address, and the reader signs in with their password.
  - "the email step checks the password again": a wrong password there gives "That name and password do not match." and sends nothing.
  - "an account from before meets the email step": a reader whose `email` was set to null by SQL cannot use an existing session (the header shows "Sign in"), is sent to `/login/email` on signing in, and after confirming sees their works again.
  - "the email step is of no use for a confirmed reader": posting Ada's name and password gives "This account's email is already confirmed. Sign in." and sends nothing.
- [ ] **Step 2: Run** `pnpm build && pnpm test:e2e`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `signIn` keeps its checks; when they pass and `findReaderEmail` is null it resets the limiter key and redirects to `/login/email?name=<name>`. The page fills Name from the query. `sendLink` runs the same name and password check through one helper shared with `signIn`, inside the file and not exported, and then `sendConfirmation`. Its other answers are "Mail is not set up, so a link cannot be sent.", "Too many messages were sent. Try again in an hour." and "The email could not be sent. Try again later."
- [ ] **Step 4: Run** `pnpm check && pnpm test && pnpm build && pnpm test:e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add the email step for a reader without a confirmed address`.

### Task 5: The address on the Account page

**Files:**

- Modify: `src/app/account/actions.ts`, `src/app/account/page.tsx`, `e2e/account.spec.ts`, `e2e/visibility.spec.ts`, `README.md`

**Interfaces:**

- Consumes: `findReaderEmail`, `parseEmailField` (Task 1); `sendConfirmation` (Task 2); the `mail` fixture (Task 3).
- Produces: the server action `changeEmail(state: FormState, form: FormData): Promise<FormState>`.

- [ ] **Step 1: Write the failing browser tests.**
  - `e2e/account.spec.ts`, "the account page shows the reader their address": Ada sees `ada@example.com` under an "Email" heading.
  - "a new address takes effect once confirmed": after the form the page says "Check your new address for the link. Your address changes when you confirm it." and still shows the old address; after the link is confirmed it shows the new one.
  - "changing the address needs the current password": a wrong one gives "Your current password is wrong." and sends nothing.
  - "the address a reader already has is refused": "That is already your address."
  - `e2e/visibility.spec.ts`: Ada's address is added to what a visitor and Grace must never find in Ada's public pages.
- [ ] **Step 2: Run** `pnpm build && pnpm test:e2e`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `changeEmail` with the same password check and limiter key as `changePassword`, and the Email section between Visibility and Change password.
- [ ] **Step 4: Run** `pnpm check && pnpm test && pnpm build && pnpm test:smoke && pnpm test:e2e`. Expected: PASS.
- [ ] **Step 5: Update the README's "Using it" section, then commit** `feat: show and change the address on the account page`.
