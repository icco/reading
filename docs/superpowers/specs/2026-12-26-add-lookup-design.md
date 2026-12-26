# Add lookup design

## Intent

Adding a work today means choosing a kind and filling up to eight fields by hand. Nat wants to type a title and have the site find the work online and guess the kind, author, link, ISBN, DOI, venue, fandom and word count. Logging should take seconds, so readers log as they finish things.

## Goals

- The add page starts with one box: what did you read. As the reader types a title, optionally with an author, a list of suggestions appears under it and updates with each pause in typing.
- Suggestions come from real catalogs for books and papers, ordered by how well the title matches, and from Gemini web search for AO3 fanfic.
- Picking a suggestion opens the existing work form, filled in, with the dates. The reader can correct anything before saving.
- Adding always works: no match, a failed search or a missing AI key all lead to the empty form.

## Non-goals

- Changing the edit page. It keeps the full form.
- Looking up works that are already logged, or refreshing a work's details later.
- Covers or summaries stored with a work. A book suggestion shows its Open Library cover; nothing new is saved.
- Scraping Goodreads or Google Scholar. Neither has an API and both block scraping.

## Anti-goals

- An ISBN, DOI or word count the AI made up. Identifiers and numbers come only from a source record. The one exception is a fanfic link, which comes from Gemini web search and is kept only when it has the shape of an AO3 work address.
- A stranger with an account running up the AI bill. Sign-up is open, so lookups are limited per reader and the model is the cheapest one available.
- A slow or broken source blocking the page. Each source has a short timeout and its failure only removes its results.
- Suggestions that flicker back to an older query. A late answer to an earlier keystroke is dropped.

## Approaches

Decided with Nat on 2026-12-26.

- Where guesses come from. Real catalogs first (picked). Search Open Library, Crossref and OpenAlex together. The alternative, Gemini with Google Search grounding alone, is one call and reaches Goodreads and Scholar pages indirectly, but can invent identifiers.
- Fanfic. AO3 answers every request from a server with its Cloudflare "Shields are up!" 403, search and work pages alike (checked 2026-12-26). Gemini with Google Search, limited to archiveofourown.org, finds fics instead (picked). Word count stays empty, because nothing can check it. The alternatives were no fanfic suggestions, and scraping AO3 in the hope that the server is not blocked.
- How suggestions appear. As you type, no button (Nat's call). This replaced a Find it button with up to three cards.
- When the AI ranks. Never (Nat's call after a live test). Gemini through LiteLLM took 4.5 to 5 seconds per call, even for "say hi", so ranking every update would hold the list back by seconds. Catalog suggestions use the title-match order below, and Gemini only runs the AO3 search. Earlier picks, all dropped: ranking on every update; catalogs only with no AI; catalog order first with an AI re-rank when it lands.
- Dates after picking a match. Finished starts as today (picked); the reader clears it for something still being read. The alternative kept both empty, as `/add` does now. "Fill it in yourself" keeps both empty.
- Book covers. Allow Open Library covers in the content security policy (picked). The alternatives were no covers, and proxying covers through the site.
- Gemini only finds fanfic. Every field of a book or paper comes from a catalog record.

## What people see

1. `/add` shows a box "What did you read?" and a "Fill it in yourself" link.
2. After 3 characters and a pause of about 300ms, a list opens under the box with up to five suggestions: title, author, kind badge, and one line of detail (year and small cover for a book, venue and year for a paper, fandom and word count for a fic). It shows a quiet loading state while a lookup runs and keeps the previous suggestions until new ones arrive. The last row, "None of these", opens the empty form with the typed title.
3. Arrow keys move through the list, Enter or a click picks, Escape closes it. The box and list follow the combobox pattern so screen readers announce suggestions.
4. Picking a suggestion shows the existing form filled from it, with Finished set to today and Started empty. Add to the log saves it.
5. No matches or a failed lookup shows "No matches" in the list, with "None of these" still there.
6. A reader over the lookup limit sees "Too many lookups, try again in a few minutes" in the list, with "None of these" still there.

## How it works

- A new `src/lib/lookup/` module. One function per source returns candidates in a shared shape: kind, title, creators, url, isbn, venue, doi, fandom, wordCount, year, cover, and the source name. Each source fetches with a 3 second timeout and returns no candidates on any failure, logging the error.
- Sources:
  - Books: Open Library search API (no key).
  - Papers: Crossref works API (no key; send a contact `mailto` the operator configures, not a personal address in code). OpenAlex works API too when `OPENALEX_API_KEY` is set, since OpenAlex now shares one tiny free budget across all keyless callers on an address (builder's call).
  - Fanfic: Gemini with the Google Search tool, asked for AO3 works matching the query, returning title, authors, fandom and URL as JSON. A result whose URL is not `https://archiveofourown.org/works/<digits>` is dropped. It runs only after a longer pause (about 1 second), because search grounding costs more per call, and its results join the list when they arrive. Without a key there are no fanfic suggestions.
- Each source's results are cached in memory by normalized query for 10 minutes, so retyping or backspacing does not refetch or call Gemini again.
- The lookup runs the catalog sources together and orders their results: exact title match first, then titles starting with the query, then source order, at most five. The fanfic search uses the cheapest Gemini model the gateway routes that supports Google Search (`gemini-3.1-flash-lite` on 2026-12-26: $0.25 in and $1.50 out per million tokens against $0.30 and $2.50 for 3.5 Flash-Lite, and the same $14 per 1,000 searches after 5,000 free a month, per https://cloud.google.com/vertex-ai/generative-ai/pricing; 2.5 Flash-Lite was cheaper but retired on 2026-10-20) and takes about 5 seconds, so its results join the list when they arrive.
- Without `GEMINI_API_KEY`, or when Gemini fails, there are no fanfic suggestions. Lookup still works in development and tests without a key.
- Lookups go through a GET Route Handler, `/add/lookup?q=...&fanfic=1`, not a Server Action: Next.js dispatches a client's Server Actions one at a time, so typing would queue them (`node_modules/next/dist/docs/app/guides/server-actions.md`). The client cancels the request for a superseded query. The handler answers 401 without a signed-in reader, validates the query (3 to 300 characters) and applies a per-reader limit of 120 lookups per 10 minutes, kept in memory like the sign-in limiter. A cached result for the same query does not count against the limit.
- The client tags each lookup with a sequence number and ignores any answer older than the newest one shown.
- The page policy in `src/proxy.ts` adds `https://covers.openlibrary.org` to `img-src`. The asset policy stays as it is.
- Source base URLs come from env vars defaulting to the real hosts, so the e2e run points them at a local fake server, like the SMTP sink.
- The add page becomes a client component: the search box with its suggestion list, then `WorkForm` with `initial` set from the picked match. `addWork` is unchanged.
- Configuration: `GEMINI_API_KEY`, `GOOGLE_GEMINI_BASE_URL`, `LOOKUP_CONTACT` and optional `OPENALEX_API_KEY` env vars, server-side only, added to `.env.example` and the README.
- Tests: each source parser against a saved fixture response; the fanfic parser, including addresses that are not AO3 works; the title-match ordering; the cache; the limiter. The e2e test covers "Fill it in yourself", typing into the box and picking a suggestion with the keyboard, against the fake source server so CI does not reach the internet.

## Deployment

- An icco.me PR adds a LiteLLM virtual key for reading and the three env vars to the `reading` service on mist, like `recommender` and `art`. Nat merges it; this repo's PR does not depend on it, because the lookup works without a key.

## Left to the builder

- Exact prompt wording and the JSON schema for Gemini's reply.
- Suggestion list layout within daisyUI.
- The exact pause and timeouts, within what keeps the list feeling live.
