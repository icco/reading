# reading

A reading log anyone can keep, built for [reading.natwelch.com](https://reading.natwelch.com). Each reader logs books, papers and fanfic, grouped by the year each was finished. A log is private until its reader makes it public, and a note shows only to its author unless they choose to show it.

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

## Using it

- Sign up at `/signup` with a name, an email address and a password, then open the link the site mails you and sign in with your email. A forgotten password is reset by email from the sign-in page.
- Your log is at `/readers/<name>`. It starts private: its page answers 404 to everyone but you. Make it public, or private again, on the Account page.
- To add something, type its title on the Add page and press Enter. It is logged as finished today, with any notes you typed. Picking a suggested book or paper opens the form filled in.
- Click an entry in the log to see its details. On your own log you can edit it, delete it and keep notes on it in Markdown. Tick the box under a note to show it on your public log.
- The Account page changes your password and email address, manages your API keys, and deletes your account.
- [docs/api.md](docs/api.md) describes the API.

## Checks

The tests empty the database at `DATABASE_URL`, so point it at a scratch database. Its role needs `CREATEDB`: the migration test makes a database of its own beside it and drops it afterwards.

| Command            | Purpose                                                       |
| ------------------ | ------------------------------------------------------------- |
| `pnpm check`       | ESLint, type checking and formatting                          |
| `pnpm test`        | Vitest against Postgres                                       |
| `pnpm build`       | Production build                                              |
| `pnpm test:smoke`  | Starts the production server and checks routes and headers    |
| `pnpm test:e2e`    | Playwright against the production build, after `pnpm build`   |
| `pnpm db:generate` | Writes a migration to `drizzle/` after a change to the schema |

Playwright needs a browser once: `pnpm exec playwright install chromium`.

## Deploying

CI publishes `ghcr.io/icco/reading:main` from `main`. The container listens on port 8080, applies migrations at startup and exits if it cannot. `/healthz` answers without touching the database. To build the image yourself:

```sh
export NODE_AUTH_TOKEN="$(gh auth token)"
docker build --secret id=npm_token,env=NODE_AUTH_TOKEN -t reading .
```

| Setting            | Purpose                                                                     |
| ------------------ | --------------------------------------------------------------------------- |
| `DATABASE_URL`     | The Postgres database. Required                                             |
| `SMTP_HOST`        | The mail server                                                             |
| `SMTP_PORT`        | 587 when unset. Port 465 is encrypted from the start                        |
| `SMTP_USER`        | Sign-in name, when the server asks for one                                  |
| `SMTP_PASSWORD`    | Its password                                                                |
| `EMAIL_FROM`       | The sender, such as `Reading Log <reading@example.com>`                     |
| `SMTP_REQUIRE_TLS` | Set to `false` only for a local test server. Otherwise STARTTLS is required |
| `LOOKUP_CONTACT`   | An address Crossref may write to about the site's requests                  |
| `OPENALEX_API_KEY` | Adds OpenAlex to the paper search                                           |

- Mail is on when `SMTP_HOST` and `EMAIL_FROM` are set. Without it sign-up and password reset are closed, and a reader with no confirmed address cannot sign in.
- Run it behind one reverse proxy that sets `X-Forwarded-For`. The rate limits read the client's address from the last entry of that header, and keep their counts in memory.
- A daily job runs [semantic-release](https://semantic-release.gitbook.io): any commit since the last tag cuts a release, with a GitHub release, `CHANGELOG.md` and the version in `package.json`.

## Design

[docs/design.md](docs/design.md) says how the site works and why, with every rule and limit.
