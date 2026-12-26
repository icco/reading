# Password reset design

## Intent

A reader who forgot their password gets back in on their own, through the email address they confirmed. With that in place the operator command `set-password` is removed, so nothing outside the site writes a password or an address. This design adds to the [email verification design](2026-12-26-email-verification-design.md) and replaces its non-goal "Password reset by email" and its operator command `set-password`.

## Goals

- The sign-in page links to a "Forgot password" page that asks for an email address and mails a reset link to it when a reader has confirmed that address.
- The link lets the reader choose a new password.
- `set-password` is gone from the repository, the image, CI and the docs. `delete-reader` stays.

## Non-goals

- Recovering an account that has no confirmed address. It has nowhere to send a link, and its reader confirms an address at sign-in, which takes the password.
- A reminder of a forgotten name other than the reset message, which greets the reader by name.
- A message telling the reader afterwards that their password was changed.
- Any way for an operator to set a password or an address.

## Anti-goals

- The Forgot password page telling a visitor whether an address has an account: not in what it says, and not in how long it takes to answer.
- A reset link going anywhere but the confirmed address stored on the account.
- An old session, a pending address link or an earlier reset link still working after the password was reset.
- The page being usable to flood a reader's inbox.
- A password or an address in a log line.

## Approaches

Decided with Nat on 2026-12-26.

- What replaces `set-password` for a forgotten password. Reset by email (Nat's pick). The alternatives were nothing, where the reader signs up again under a new name, and keeping the command.
- What the page asks for. The email address (Nat's pick). Asking for the name would let anyone make the site mail any reader, since names are public. Asking for both would leave a reader who is unsure of either with nothing and no way to tell why.
- What the link does. It opens a page that asks for a new password twice (my call). Mailing a temporary password was dropped: it puts a working password in a mailbox.
- Whom it signs in. Nobody (follows Nat's earlier call): every session starts from the password.
- Where reset links are stored. In a table of their own, not as a second kind of row in `email_tokens` (my call): the two links have different lifetimes and different rules for when they stop working.
- How the page keeps its timing the same. Everything that depends on the address runs after the response, through `after` from `next/server` (my call after review). The docs shipped with this Next version say it works in Server Functions and is fully supported under `next start`. It is best effort: a request lost because the server stopped is not retried, and the reader asks again.
- How the mail limits stay silent. A request counts against the address typed and the site whether or not the address has an account (my call after review). Counting only real messages would let a visitor fill an address's limit with reset requests and then learn from the sign-up form whether it was full. The cost: three reset requests for an address hold back any other mail to it for the hour.

Accepted with this choice: whoever controls the confirmed address controls the account. If a reader mistypes a new address and a stranger confirms it, that stranger can reset the password. The Account page shows the address, so the reader can see it and put it right.

## What people see

Sign-in page: a link "Forgot your password?" under the form. The Account page has the same link under its change-password form, for a reader who is signed in and no longer knows their password.

Forgot password page, at `/login/forgot`: one field, "Email", and a button "Send reset link". Whatever address is typed, the answer is "If that address belongs to an account, we sent a link to it. It works for one hour." The page works the same for a signed-in reader as for a visitor.

The message: plain text, subject "Reset your password for Reading Log". It greets the reader by name, gives one link, says the link works for one hour, and says that if they did not ask for this they can ignore the message and their password stays as it is.

The link opens `/reset?token=...`, which shows "Choose a new password", names the reader whose log it is for, and asks for the new password twice with a button "Change password". Opening the page changes nothing. A link that is unknown, used or older than one hour shows "This link no longer works" with a link back to the Forgot password page.

After the change nobody is signed in, also when another reader was signed in in that browser. The reader lands on the sign-in page, which says "Your password is changed. Sign in."

When mail is not configured: the Forgot password page says "Password reset is not available for now" and shows no form.

## Rules

- The address typed is matched against confirmed addresses without regard to case. An address still waiting to be confirmed matches nothing. The message goes to the address as stored on the account, never to the text that was typed.
- Before it answers, the page only checks the shape of the address and counts the request against the client. Looking the address up, the mail limits, making the link and sending all run after the response. The answer is the same in every case: no account, a limit reached, or a mail server that is down. A message that could not be sent is logged by its error codes and the reader's id, as confirmation messages are, and its link is withdrawn.
- A reset link is single use, lasts one hour, and is stored as a hash like the other links. A reader has at most one: the table allows one row per reader, and making a link replaces it.
- Using a link removes its row in the same transaction that sets the password, and only the request that removed it goes on. Two presses of one link change the password once.
- Resetting the password removes all of the reader's reset links and pending address links and ends all of their sessions, in one transaction with the new password hash.
- A reset link also stops working when the reader changes their password on the Account page, and when they confirm an address, because the link was mailed to the address before it.
- The new password follows the rules used everywhere else: 12 characters at least, the site's maximum at most, typed twice.
- A reset clears the count of failed sign-ins for that reader from the client that made it (my call). A reader who was locked out by wrong guesses, the usual road to this page, can then sign in at once from that client. A count held against another client runs out in fifteen minutes as before.
- Limits, in memory like the existing ones: five requests an hour per client address, counted first and whatever address is typed. Each request then counts against the existing mail limits of three an hour to one address and sixty for the site, whether or not the address has an account. The limit of three an hour for one reader is counted when there is one. Past any of them nothing is sent.
- Links are built from the site's canonical origin in `src/lib/site.ts`, never from the request.
- The reset page is kept out of search and sends no referrer, as the confirm page does.

## Data

- `password_tokens`: `id`, `reader_id` (unique, deleted with the reader), `token_hash` (unique), `expires_at`, `created_at`.

## Removing `set-password`

- The script, its tests and its bundle in the image go. `delete-reader` is the only operator command left.
- The browser tests create the readers Ada and Grace by writing them to the database with the site's own password hashing, each with the confirmed address `<name>@example.com` as now.
- CI's check of the operator commands in the image creates the reader it deletes some other way.
- The README and `AGENTS.md` lose the command and the exception that let it write an address. An account without a confirmed address can then only get one through the site, so it cannot sign in while mail is off.

## Left to the builder

- Whether the reset links share helpers with `src/lib/email-tokens.ts`.
- The wording of the pages beyond the lines quoted here.
- How CI's image step makes the reader it then deletes.
