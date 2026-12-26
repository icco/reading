# reading

A reading log anyone can keep, built for [reading.natwelch.com](https://reading.natwelch.com). Each reader has their own log of books, papers and fanfic, grouped by the year each was finished. A log is private until its reader makes it public. Notes show only to their author. An account needs a confirmed email address.

## Run it

Use Node 26, pnpm, and a Postgres database. `@icco/react-common` comes from GitHub Packages, so installing needs a token with `read:packages`.

```sh
nvm use
export NODE_AUTH_TOKEN="$(gh auth token)"
printf '%s\n' '//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}' >> ~/.npmrc
pnpm install --frozen-lockfile
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/reading
pnpm dev
```

Open <http://localhost:8080>. The server applies database migrations when it starts.

## Readers

Anyone can sign up at `/signup` with a name, an email address and a password. A name is 2 to 30 letters, digits, hyphens or underscores. The site sends a link to the address, and the reader can sign in once they have opened it and confirmed. A link works once, for 24 hours. Nobody else sees the address.

A reader who forgot their password follows "Forgot your password?" on the sign-in page and types their address. The site sends a link to the address on the account, and answers the same whether or not there is one. The link works once, for one hour: it asks for a new password, ends the reader's sessions and signs nobody in.

Readers change their own password and email address, and delete their own account, on the Account page. A new address takes effect once the link sent to it is confirmed.

An operator removes a reader with everything they own from a checkout:

```sh
node scripts/delete-reader.ts Ada
```

It needs `DATABASE_URL`, does not ask first, and prints what it removed. In the container the command is `node delete-reader.mjs Ada`, for example `docker exec <container> node delete-reader.mjs Ada`.

## Using it

- Your log is at `/readers/<name>`. It lists finished readings under their year, and unfinished ones under "Reading now". Filter by kind.
- A log starts private: its page and its works answer 404 to everyone but you. Make it public, or private again, on the Account page.
- To add a work, type its title on the Add page and pick a suggestion, or fill in the form yourself. Books come from Open Library, papers from Crossref (and OpenAlex with a key), and AO3 fanfic from a Gemini web search.
- Sign in to add a work, log another reading of it, and write notes in Markdown on your readings. Nobody else sees your notes, also when your log is public.
- Your works are yours alone to change. Adding a work that matches one of yours logs a reading of it, and an edit that makes one match another of yours merges the two. Deleting the last reading of a work removes the work.

## Checks

The tests empty the database at `DATABASE_URL`, so point it at a scratch database. Its role needs `CREATEDB`: the migration test makes a database of its own beside it and drops it afterwards.

| Command            | Purpose                                                       |
| ------------------ | ------------------------------------------------------------- |
| `pnpm check`       | ESLint, type checking and formatting                          |
| `pnpm test`        | Vitest against Postgres                                       |
| `pnpm build`       | Production build and the two bundled operator commands        |
| `pnpm test:smoke`  | Starts the production server and checks routes and headers    |
| `pnpm test:e2e`    | Playwright against the production build, after `pnpm build`   |
| `pnpm db:generate` | Writes a migration to `drizzle/` after a change to the schema |

Playwright needs a browser once: `pnpm exec playwright install chromium`.

## Deploying

CI publishes `ghcr.io/icco/reading:main` from `main`. The container listens on port 8080, needs `DATABASE_URL`, applies migrations at startup and exits if it cannot. `/healthz` answers without touching the database.

Run it behind a reverse proxy that sets `X-Forwarded-For`. Sign-in allows five failures per name and address in fifteen minutes, and sign-up and password reset each allow five attempts per address in an hour. All three take the address from the last entry of that header and keep their counts in memory, so they reset on restart. The last entry must be the client's address, as it is behind a single Caddy: a proxy chain that adds its own address after the client's would turn them into limits on everyone at once.

Confirmation and reset links go out by SMTP. Mail is on when `SMTP_HOST` and `EMAIL_FROM` are set. Without them the site runs with sign-up and password reset closed, and a reader who has no confirmed address cannot get a link, so they cannot sign in. Set mail up before upgrading from a version without addresses.

| Setting            | Purpose                                                                     |
| ------------------ | --------------------------------------------------------------------------- |
| `SMTP_HOST`        | The mail server                                                             |
| `SMTP_PORT`        | 587 when unset. Port 465 is encrypted from the start                        |
| `SMTP_USER`        | Sign-in name, when the server asks for one                                  |
| `SMTP_PASSWORD`    | Its password                                                                |
| `EMAIL_FROM`       | The sender, such as `Reading Log <reading@example.com>`                     |
| `SMTP_REQUIRE_TLS` | Set to `false` only for a local test server. Otherwise STARTTLS is required |

The site sends at most three messages to one address an hour, three for one reader, and sixty in all. A request for a reset link counts as a message to the address typed, whether or not it has an account. These counts are in memory too.

The Add page looks works up as a reader types. Each reader gets 120 uncached lookups in ten minutes, and results stay in memory for ten minutes.

| Setting                  | Purpose                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `GEMINI_API_KEY`         | Turns on fanfic suggestions, found by a Gemini web search  |
| `GOOGLE_GEMINI_BASE_URL` | A Gemini gateway such as LiteLLM, instead of Google's API  |
| `LOOKUP_CONTACT`         | An address Crossref may write to about the site's requests |
| `OPENALEX_API_KEY`       | Adds OpenAlex to the paper search                          |

```sh
export NODE_AUTH_TOKEN="$(gh auth token)"
docker build --secret id=npm_token,env=NODE_AUTH_TOKEN -t reading .
```

The design is in [docs/superpowers/specs](docs/superpowers/specs): the [reading log](docs/superpowers/specs/2026-12-25-reading-log-design.md), [sign-up](docs/superpowers/specs/2026-12-26-sign-up-design.md), which supersedes it where the two differ, and [email verification](docs/superpowers/specs/2026-12-26-email-verification-design.md), which adds to sign-up.
