# Design

How the reading log at [reading.natwelch.com](https://reading.natwelch.com) works, and why. The [README](../README.md) covers running, using and deploying it.

## Intent

A place where anyone can keep a log of what they read: books, papers and fanfic, laid out by year, with notes on each. Logging takes seconds, so readers log as they finish things.

## Goals

- Anyone can sign up without an operator, with an email address they confirmed.
- Each reader has their own log, private until they make it public.
- Adding takes a title. Suggestions from real catalogs fill in the rest.
- A reader who forgot their password gets back in on their own.
- A reader's own programs can read and write their log.

## Non-goals

- Importing from Goodreads or any other tracker.
- Ratings, reviews, shelves, tags, reading goals, feeds.
- A list, directory or search of readers, or following other readers.
- Admin accounts, a moderation page or operator commands.
- Privacy per entry. Visibility is one switch for the whole log, and one per note.
- An API without a key, OAuth, or webhooks.
- Suggestions for fanfic. AO3 refuses requests from servers, so a fic is typed in by hand.
- Mail other than the confirmation and reset links, and HTML mail.

## Anti-goals

- A note reaching anyone but its author, unless they chose to show it.
- Anything in a private log reaching anyone else through a page, route, error, title or sitemap.
- A reader changing or deleting something another reader owns.
- A reader's address reaching anyone but that reader, on a page or in an error, title or log line.
- A form telling a visitor whether an address has an account, by what it says or how long it takes.
- The site being usable to flood an inbox, or worth a spammer's time.
- An ISBN or DOI that no catalog record gave.
- A slow or broken catalog blocking the Add page.

## Decisions

- Anyone can create an account. Invite links and sign-up that waits for approval were the alternatives. Open sign-up means no signed-in reader is trusted, which is why readers are kept apart everywhere else.
- A log entry is one row: a title, its details, the dates and the notes. Earlier versions had works shared between readers, then a work per reader with several readings and a kind. Both were dropped: reading something again is a new entry, and an entry has no page of its own.
- Notes are visible only to their author until they show one on their public log. Showing a note is a choice per entry and off by default, so making a log public never reveals a note.
- Sign-in asks for the email address, not the name. Names are public, so a name would give away half of what signing in takes.
- The API takes only a key, never the session cookie, so another site cannot make a signed-in browser call it. Each key is read-only or read-write, so one given to another tool can be harmless.
- Public logs need a key too. One rule covers every call, and the limit counts per reader.
- Data access is Drizzle on the `postgres` driver, with generated SQL migrations applied when the server starts.
- A reader cannot sign in until they have confirmed an address. Signing in at once with a private log would let unconfirmed accounts store data.
- No link signs anyone in. Every session starts from the password, so a mistyped address never opens a log to a stranger.
- A link opens a page with one button, and the button does the work. A mail scanner that fetches links would otherwise use the link up.
- Password reset asks for the email address. Asking for the name would let anyone make the site mail any reader, since names are public.
- Whoever controls the confirmed address controls the account. The Account page shows the address so the reader can put a mistake right.
- Suggestions appear as the reader types, with no button, and come from catalogs only. Ranking them with a language model was tried and took about five seconds a call.
- Lookups go through a GET route handler, not a Server Action, because Next.js runs a client's Server Actions one at a time and typing would queue them.

## Pages

- `/`: what the site is, with links to sign up and sign in. A signed-in reader goes to their own log.
- `/signup`: a name, an email address and the password twice. It answers "Check your email" and signs nobody in.
- `/confirm`: the page a confirmation link opens. Its button confirms the address.
- `/login`: email address and password. It links to `/login/email`, where a reader with no confirmed address has a link sent. That page asks for the name and password, because no address finds them yet.
- `/login/forgot`: an email field. The answer is the same whatever address is typed.
- `/reset`: the page a reset link opens. It asks for the new password twice, ends the reader's sessions and signs nobody in.
- `/readers/<name>`: the log. "Reading now" on top, then one section per year of the finish date, newest first. An entry opens in place to show its details. Others see its note if it is public. Its owner sees every note and can edit or delete the entry there.
- `/add`: a title box with suggestions and a notes field. Enter logs the title as finished today, picking a suggestion opens the full form filled in, and "Add details first" opens it with what was typed.
- `/account`: the reader's address, forms to change the password and the address, the switch between private and public, the API keys, sign out and delete account.
- `/api/v1`: the API, described in [api.md](api.md).

## Rules

Readers:

- A name is 2 to 30 characters from `A-Z`, `a-z`, `0-9`, hyphen and underscore, unique ignoring case. Names from before the rule keep working.
- A password is 12 to 1000 characters, hashed with Argon2id from `node:crypto`.
- A session is a random token in an HttpOnly, SameSite=Lax cookie, Secure in production, stored hashed and valid for 90 days. It counts only while its reader has a confirmed address. Changing the password ends the reader's other sessions.
- Deleting an account asks for the password and removes the reader with their entries, links and sessions.

Entries:

- Only the title is required. The other fields are author, link, ISBN, DOI, venue, fandom, word count, start date, finish date and notes.
- The finish date cannot be before the start date. An entry with no finish date is under "Reading now", and the others are under the year of their finish date.
- Only its reader can change or delete an entry. The library functions take the reader's id and enforce it.
- Notes are Markdown, rendered without raw HTML or images. A private one is read from the database only for its author.

Visibility:

- A private log answers 404 to everyone but its reader, exactly as a missing one does.
- A log page is marked `noindex`, links in entries and notes carry `rel="nofollow ugc noopener noreferrer"`, and the sitemap lists only the home page.

API keys:

- Making a key asks for the password, because a key outlives the session. It is a random token, shown once and stored hashed. It counts only while its reader has a confirmed address.
- The Account page lists each key's name, access and last use, and revokes it.
- Resetting a forgotten password revokes every key. Changing the password does not.
- A key reads its reader's whole log with every note. Of another reader's log it reads what a visitor sees.
- Entries sent as JSON follow the same rules as the forms.

Email addresses:

- `readers.email` holds only a confirmed address, unique ignoring case. An address waiting for confirmation lives with its link.
- A confirmation link works once, for 24 hours, and is stored as a hash. A new link for a reader removes their earlier ones.
- One account per address, enforced when the link is confirmed, not at sign-up, so the sign-up form never tells whether an address has an account.
- A sign-up whose message cannot be sent is undone. A sign-up that was never confirmed gives its name back once its link has expired, if it has no entries.
- A new address takes effect only once it is confirmed. The old one stays until then.
- Links are built from the canonical origin in `src/lib/site.ts`, never from the request.

Password reset:

- The address typed is matched against confirmed addresses, and the message goes to the address as stored.
- Before it answers, the page only checks the shape of the address and counts the request against the client. Everything that depends on the address runs after the response, through `after` from `next/server`.
- A reset link works once, for one hour. A reader has at most one.
- Resetting removes the reader's reset and confirmation links and API keys and ends all of their sessions, in one transaction with the new password.

Limits, all in memory, so they reset on restart:

- Sign-in: five failures per email address and client address in fifteen minutes. The page that sends a confirmation link counts the same way by name, and finds only readers with no confirmed address. One client address gets fifty failures over all accounts. Using a mailed link clears the count for its reader's address. An unknown address takes as long to refuse as a wrong password.
- Sign-up and reset requests: five each per client address in an hour.
- Mail: three messages to one address an hour, three for one reader, sixty for the site. A reset request counts against the address typed whether or not it has an account.
- Lookups: 120 uncached lookups per reader in ten minutes.
- API: 300 requests per reader in five minutes, over all of their keys.

## Lookup

- The Add page asks `/add/lookup?q=...` once the title has 3 to 300 characters and the reader has paused for 300ms. It cancels the request for a query that was replaced, and shows a loading sign while one is on its way.
- The handler refuses cross-site requests and readers who are not signed in, then applies the limit. A reader over the limit is refused also for a cached query, so the answer never shows what others searched for.
- Books come from Open Library and papers from Crossref, and from OpenAlex when `OPENALEX_API_KEY` is set. Each catalog has three seconds, and its failure only removes its results.
- Results are ordered by how well the title matches: exact, then titles that start with the query, then titles and authors that hold every word typed. Within a tier each catalog takes a turn. At most five are shown, and papers with the same DOI are shown once.
- A complete answer is cached in memory for ten minutes.
- The content security policy allows cover images from Open Library and the Internet Archive.
- The catalogs' base addresses come from the environment, so the browser tests point them at a local fake.

## Data

- `readers`: name, password hash, whether the log is public, the confirmed address.
- `entries`: one row per log entry, deleted with its reader.
- `api_keys`: name, access, hashed token and last use, deleted with their reader.
- `sessions`, `email_tokens`, `password_tokens`: hashed tokens with an expiry, deleted with their reader. `password_tokens` allows one row per reader.

The schema is `src/lib/db/schema.ts` and the migrations are in `drizzle/`.
