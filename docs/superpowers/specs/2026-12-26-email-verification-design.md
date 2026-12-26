# Email verification design

The [password reset design](2026-12-26-password-reset-design.md) replaces what this document says about a forgotten password and the operator command `set-password`: readers reset their own password by email, and the command is gone.

## Intent

Every account on reading.natwelch.com has an email address its reader has confirmed. Open sign-up becomes accountable, and each account can be reached. This design adds to the [sign-up design](2026-12-26-sign-up-design.md) and replaces its non-goal "Email addresses".

## Goals

- Sign-up asks for an email address and sends a message with a confirmation link.
- A reader cannot sign in until they have confirmed an address.
- An account from before this change adds and confirms an address at its next sign-in.
- A reader can change their address, and the change takes effect only once the new address is confirmed.

## Non-goals

- Password reset by email. A forgotten password is still replaced by an operator.
- Any other mail: no notifications, digests or newsletters.
- HTML mail. The message is plain text.
- Sweeping up abandoned sign-ups on a schedule.

## Anti-goals

- A reader's address reaching anyone but that reader: not on a page, in a title, in an error, or in a log line.
- The sign-up form telling a visitor whether an address already has an account.
- The site being usable to flood a stranger's inbox, or to send enough mail to hurt the mail server's standing.
- A missing or broken mail setting taking the site down.

## Approaches

Decided with Nat on 2026-12-26.

- What a reader can do before confirming. Nothing: they cannot sign in (picked). The alternative signed them in at once with a private log and held back only going public, which lets unconfirmed accounts store data.
- How mail is sent. SMTP to the site's own mail server with a mailbox for this site, through `nodemailer` (Nat's call on the server, mine on the library). A hosted mail API was not considered: the server exists and already sends for another site.
- Whom the link signs in. Nobody: every session starts from the password (Nat's call after review). The link goes wherever the address typed points, and a mistyped one at the email step or on the Account page would otherwise sign a stranger in to a reader's log and notes. The first design had the link sign the reader in.
- What a mail scanner does to the link. The link opens a page with one button, and pressing the button confirms (my call). Confirming on the plain page load would let a scanner that fetches links use up the link before the reader sees it.

## What people see

Sign-up: name, email and password. On success the page says "Check your email", names no address, and says to sign in once the address is confirmed. Nobody is signed in.

The message: plain text, subject "Confirm your email for Reading Log". It greets the reader by name, gives one link, says the link works for 24 hours, and says to ignore the message if they did not sign up.

The link opens `/confirm?token=...`, which shows "Confirm your email" and one button. Pressing it confirms the address and signs nobody in. A reader who is signed in goes back to their Account page, and anyone else is sent to sign in with "Your email is confirmed. Sign in to open your log." A link that is unknown, used or older than 24 hours shows "This link no longer works. Sign in to get a new one."

Sign-in: a reader with a confirmed address signs in as today. When the name and password are right but the account has no confirmed address, the page says "Confirm your email to sign in" and shows an email field and a "Send link" button. Sending posts the name, password and address together, so the password is checked again, and a fresh link goes to the address given. This one step serves a reader who lost the message, a reader who mistyped their address at sign-up, and an account from before this change.

Account page: shows the reader's address, and a form to change it that asks for the new address and the current password. The link goes to the new address, and the old address stays until the new one is confirmed.

When mail is not configured: the sign-up page says "Sign-up is closed for now", and the send-link and change-address forms say mail cannot be sent. A reader with a confirmed address is not affected. A reader without one cannot sign in until mail works or an operator sets their address with `set-password`.

## Rules

- An account is confirmed when it has an address. `readers.email` holds only a confirmed address and is unique without regard to case. An address waiting for confirmation lives with its link, not on the reader.
- One account per address, enforced when the link is confirmed, not at sign-up: sign-up with an address that already has an account behaves exactly like any other sign-up. Confirming it says "This address already belongs to another account. Sign in to that one instead." and confirms nothing. This is the only place that fact is told, and only to someone who holds the mailbox.
- A link is single use, lasts 24 hours, and is stored as a hash like a session token. Making a new link for a reader removes their earlier ones. Confirming removes all of them, and so does a new password, on the Account page or by `set-password`.
- The password typed at the email step counts against the sign-in limit, and the one typed to change an address against the Account page's limit.
- Limits, in memory like the existing ones: three messages to one address an hour, three messages for one reader an hour, and sixty messages an hour for the whole site. The sign-up limit of five attempts per client address an hour stays and is counted first.
- A sign-up whose message cannot be sent is undone, so the name is free again, and the visitor is told to try later. The failure is logged without the address.
- A sign-up that was never confirmed gives its name back: when someone signs up with a name held by an account that has no address, owns no works, and has a link that has expired, that account is deleted first. An account from before this change has no link until its reader asks for one, so it is never removed this way while untouched.
- A session counts only while its reader has a confirmed address. Deploying this therefore signs out every account from before the change, and each meets the email step at its next sign-in.
- Links are built from the site's canonical origin in `src/lib/site.ts`, never from the request.
- An address is at most 254 characters and is checked for shape only. It is stored as typed, trimmed.

## Data

- `readers.email`: text, nullable, unique on `lower(email)`.
- `email_tokens`: `id`, `reader_id` (deleted with the reader), `email` (the address the link confirms), `token_hash` (unique), `expires_at`, `created_at`.
- Deleting an account, on the Account page or by `delete-reader`, removes the address and the links with it.

## Settings

`SMTP_HOST`, `SMTP_PORT` (587 when unset), `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM`. The connection must upgrade with STARTTLS, unless `SMTP_REQUIRE_TLS=false`, which exists only for a local test server. Mail counts as configured when `SMTP_HOST` and `EMAIL_FROM` are set. The password stays server-side and out of the image.

## Operator commands

- `set-password NAME [EMAIL]`: sets the password as today. With an address it also sets that address as confirmed, because the operator vouches for it. Creating a reader needs the address.
- `delete-reader`: unchanged apart from what it removes.

## Left to the builder

- How tests receive mail: a local SMTP sink is preferred over a second code path in the mail module.
- The wording of the pages beyond the lines quoted here.
- Whether the confirm page and the send-link step are new routes or states of existing pages.
