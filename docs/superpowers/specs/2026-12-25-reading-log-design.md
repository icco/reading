# Reading log design

## Intent

A shared log of what Nat and Mel read, at reading.natwelch.com. One place for books, papers and fanfic, with notes on each, laid out by year.

## Goals

- Record books, papers and fanfic.
- Each reader logs their own reading of a work, with dates and notes.
- The home page groups finished readings by year, newest first.
- The list is public. Notes show only to a signed-in reader.
- Each reader signs in with their own password.

## Non-goals

- Importing from Goodreads or any other tracker. The log starts empty.
- Looking up titles, covers or metadata from outside services.
- Ratings, reviews, shelves, tags, reading goals, feeds.
- Sign-up, password reset by email, more than a handful of readers.

## Anti-goals

- A note reaching a signed-out visitor through any page, route or error.
- A third party being able to create an account or change the list.

## Constraints

- TypeScript, started from icco/nextjs-template, data in Postgres.
- Follows the template: Next.js App Router, Server Components first, pnpm, Tailwind and daisyUI, standalone Docker image on port 8080, per-request nonce CSP.
- Looks like the other natwelch.com sites: Avenir Next, 16px/1.5 body, 32px weight-400 h1, `#265c83` links, one column about 800px wide.

## Approaches

Decided with Nat on 2026-12-25.

- Data access. Drizzle ORM on the `postgres` driver with generated SQL migrations applied at startup (picked: typed queries and a migration history for five related tables). Raw `postgres` with `CREATE TABLE IF NOT EXISTS` at startup has fewer dependencies but no way to evolve the schema. A separate API service was dropped as more moving parts than two readers need.
- Who can see it. Public list with private notes (picked). The alternatives were everything private and everything public.
- Sign-in. A password each (picked: no outside setup). The alternative was Google accounts limited to two addresses.

## What people see

Home page, public:

```
Reading now
  Piranesi - Susanna Clarke                    book    Mel

2026
  The Dispossessed - Ursula K. Le Guin         book    Nat   Dec 3
  Attention Is All You Need - Vaswani et al.   paper   Mel   Nov 20

2025
  ...
```

- One section per year of the finish date, newest first, rows newest first. Readings with no finish date sit in "Reading now" above the years.
- Each row links to the work's page and shows title, author, kind, reader and finish day.
- Filters for reader and kind, as links that set `?reader=` and `?kind=`.

Work page, public: title, author, kind, link, the fields for its kind, and each reading with its reader and dates. Signed in, it also shows every reader's notes under their reading, rendered from Markdown, newest last.

Signed in, a reader can:

- Add a work together with their own reading of it.
- Add their own reading to a work that already exists, including a re-read.
- Edit a work's details.
- Edit or delete their own readings and notes. Deleting the last reading of a work deletes the work.
- Change their password and sign out.

## Rules

- A work exists once. Adding a work whose kind, title and author match an existing one, ignoring case and surrounding spaces, adds the reading to the existing work. Editing a work so that it matches another one folds it into that one: its readings and their notes move, and its details fill the other's blanks.
- Fields: title (required), author, link. Books add ISBN. Papers add venue and DOI. Fanfic adds fandom and word count.
- A reading belongs to one reader and one work, with an optional start date and an optional finish date. The finish date cannot be before the start date. The year is the year of the finish date.
- A reader may only change their own readings and notes. Either reader may edit a work's details.
- Notes are read from the database only for a signed-in reader.

## Sign-in

These are implementation calls, not decisions Nat made.

- Readers are rows in the database. There is no sign-up page. An operator creates a reader or resets a password with `node set-password.mjs <name>` in the image (`node scripts/set-password.ts <name>` in a checkout), which reads the password from standard input.
- Passwords are at least 12 characters, hashed with Argon2id from `node:crypto`.
- A session is a random token in an HttpOnly, SameSite=Lax cookie (Secure in production), stored hashed in Postgres, valid for 90 days. Changing a password ends that reader's other sessions.
- Sign-in is limited to five failures per name and address in fifteen minutes.

## Left to the builder

- Table and column names, page layout, component split.
- Tests: Vitest for library code against a real Postgres, Playwright for the signed-out and signed-in flows.
- Hosting and its database are set up outside this repository.
