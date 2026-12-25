# reading

A reading log for Nat and Mel, built for [reading.natwelch.com](https://reading.natwelch.com). It records books, papers and fanfic, grouped by the year each was finished. The list is public. Notes show only to a signed-in reader.

## Run it

Use Node 26, pnpm, and a Postgres database. `@icco/react-common` comes from GitHub Packages, so installing needs a token with `read:packages`.

```sh
nvm use
export NODE_AUTH_TOKEN="$(gh auth token)"
pnpm install --frozen-lockfile
export DATABASE_URL=postgres://postgres@127.0.0.1:5432/reading
pnpm dev
```

Open <http://localhost:8080>. The server applies database migrations when it starts.

## Readers

There is no sign-up page. Create a reader, or replace a forgotten password, from a checkout:

```sh
node scripts/set-password.ts Ada
```

It asks for a password of at least 12 characters and needs `DATABASE_URL`. In the container the same command is `node set-password.mjs Ada`, for example `docker exec -it <container> node set-password.mjs Ada`. Readers change their own password on the Account page.

## Using it

- The home page lists finished readings under their year, and unfinished ones under "Reading now". Filter by reader or kind.
- Sign in to add a work, log your own reading of an existing one, and write notes in Markdown on your readings.
- You can change only your own readings and notes. Either reader can correct a work's details; an edit that makes it match another entry merges the two. Deleting the last reading of a work removes the work.

## Checks

The tests empty the database at `DATABASE_URL`, so point it at a scratch database.

| Command            | Purpose                                                       |
| ------------------ | ------------------------------------------------------------- |
| `pnpm check`       | ESLint, type checking and formatting                          |
| `pnpm test`        | Vitest against Postgres                                       |
| `pnpm build`       | Production build and the bundled `set-password.mjs`           |
| `pnpm test:smoke`  | Starts the production server and checks routes and headers    |
| `pnpm test:e2e`    | Playwright against the production build, after `pnpm build`   |
| `pnpm db:generate` | Writes a migration to `drizzle/` after a change to the schema |

Playwright needs a browser once: `pnpm exec playwright install chromium`.

## Deploying

CI publishes `ghcr.io/icco/reading:main` from `main`. The container listens on port 8080, needs `DATABASE_URL`, applies migrations at startup and exits if it cannot. `/healthz` answers without touching the database.

Run it behind a reverse proxy that sets `X-Forwarded-For`. Sign-in allows five failures per name and address in fifteen minutes, takes the address from the last entry of that header, and keeps its counts in memory, so they reset on restart.

```sh
export NODE_AUTH_TOKEN="$(gh auth token)"
docker build --secret id=npm_token,env=NODE_AUTH_TOKEN -t reading .
```

The design is in [docs/superpowers/specs](docs/superpowers/specs/2026-12-25-reading-log-design.md).
