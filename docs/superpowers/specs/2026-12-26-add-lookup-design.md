# Add lookup design

## Intent

Adding a work today means choosing a kind and filling up to eight fields by hand. Nat wants to type a title and have the site find the work online and guess the kind, author, link, ISBN, DOI, venue, fandom and word count. Logging should take seconds, so readers log as they finish things.

## Goals

- The add page starts with one box: what did you read. The reader types a title, optionally with an author, and presses Find it.
- The site searches real catalogs for books, papers and fanfic and shows up to three matches.
- Picking a match opens the existing work form, filled in, with the dates. The reader can correct anything before saving.
- Adding always works: no match, a failed search or a missing AI key all lead to the empty form.

## Non-goals

- Changing the edit page. It keeps the full form.
- Looking up works that are already logged, or refreshing a work's details later.
- Covers or summaries stored with a work. A book card shows its Open Library cover; nothing new is saved.
- Scraping Goodreads or Google Scholar. Neither has an API and both block scraping.

## Anti-goals

- An ISBN, DOI, link or word count the AI made up. Identifiers and numbers come only from a source record.
- A stranger with an account running up the AI bill. Sign-up is open, so lookups are limited per reader.
- A slow or broken source blocking the page. Each source has a short timeout and its failure only removes its results.

## Approaches

Decided with Nat on 2026-12-26.

- Where guesses come from. Real sources first, then AI ranks (picked). Search Open Library, Crossref, OpenAlex and AO3 together, then give Gemini the candidates to rank and to settle the kind. The alternative, Gemini with Google Search grounding alone, is one call and reaches Goodreads and Scholar pages indirectly, but can invent identifiers.
- What the reader gets back. Up to three matches to pick from (picked). The alternatives were filling the form with the best guess, and saving the best guess straight away. Picking catches wrong editions and same-title fics before they are saved.
- Dates after picking a match. Finished starts as today (picked); the reader clears it for something still being read. The alternative kept both empty, as `/add` does now. "Fill it in yourself" and "None of these" keep both empty.
- Book covers. Allow Open Library covers in the content security policy (picked). The alternatives were no covers, and proxying covers through the site.
- Gemini fills nothing but the order and the kind (builder's call, from the anti-goals). Every other field comes from a source record.

## What people see

1. `/add` shows a box "What did you read?" with a Find it button and a "Fill it in yourself" link.
2. Find it shows up to three cards: title, author, kind badge, and one line of detail (year and cover for a book, venue and year for a paper, fandom and word count for a fic). Under them, "None of these" opens the empty form with the typed title.
3. Picking a card shows the existing form filled from that match, with Finished set to today and Started empty. Add to the log saves it.
4. No matches, or a lookup that failed, shows a short line saying so and the empty form with the title filled.
5. A reader over the lookup limit sees "Too many lookups, try again in a few minutes" and the empty form.

## How it works

- A new `src/lib/lookup/` module. One function per source returns candidates in a shared shape: kind, title, creators, url, isbn, venue, doi, fandom, wordCount, year, cover, and the source name. Each source fetches with a 5 second timeout and returns no candidates on any failure, logging the error.
- Sources:
  - Books: Open Library search API (no key).
  - Papers: Crossref works API and OpenAlex works API (no key; send a contact `mailto` the operator configures, not a personal address in code).
  - Fanfic: AO3 work search results page, parsed with jsdom (already a dependency). Title, authors, fandoms, word count and the work URL come from the listing.
- The lookup runs the sources together, then sends the query and the candidates (at most about 15) to Gemini through LiteLLM. Gemini returns the ids of the best three in order and, per id, the kind when it is ambiguous. Its answer is checked against the candidate ids; anything else is dropped. Fields shown and saved come from the candidate record, never from Gemini text.
- Without `GEMINI_API_KEY`, or when Gemini fails, the lookup falls back to a plain ordering: exact title match first, then by source order. Lookup still works in development and tests without a key.
- A Server Action `lookupWork` beside the add page starts with `requireReader()`, validates the query (1 to 300 characters) and applies a per-reader limit of 20 lookups per 10 minutes, kept in memory like the sign-in limiter.
- The page policy in `src/proxy.ts` adds `https://covers.openlibrary.org` to `img-src`. The asset policy stays as it is.
- Source base URLs come from env vars defaulting to the real hosts, so the e2e run points them at a local fake server, like the SMTP sink.
- The add page becomes a client step flow: query box, match cards, then `WorkForm` with `initial` set from the picked match. `addWork` is unchanged.
- Configuration: `GEMINI_API_KEY`, `GOOGLE_GEMINI_BASE_URL` and `LOOKUP_CONTACT` env vars, server-side only, added to `.env.example` and the README.
- Tests: each source parser against a saved fixture response; the ranking with a stubbed Gemini client, including an answer naming an unknown id; the fallback ordering; the limiter. The e2e test covers "Fill it in yourself" and a lookup against the fake source server so CI does not reach the internet.

## Deployment

- An icco.me PR adds a LiteLLM virtual key for reading and the three env vars to the `reading` service on mist, like `recommender` and `art`. Nat merges it; this repo's PR does not depend on it, because the lookup works without a key.

## Left to the builder

- The model name sent through LiteLLM, from what the gateway already routes (a `gemini-*` flash model).
- Exact prompt wording and the JSON schema for Gemini's reply.
- Card layout details within daisyUI.
- How a fetched AO3 page is matched when AO3 returns its rate limit or Cloudflare page: treat as a failed source.
