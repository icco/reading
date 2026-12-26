# Sign-up design

## Intent

Let anyone create an account on reading.natwelch.com and keep their own reading log there. The site stops being one shared list for Nat and Mel and becomes a place where each reader has their own page.

This design supersedes the [2026-12-25 design](2026-12-25-reading-log-design.md) wherever the two differ, including the shared public list, shared works and editing permissions, notes shown to every signed-in reader, operator-only account creation, and the sign-up and reader-count non-goals. Requirements that do not conflict with this design still stand.

## Goals

- Anyone can sign up with a name and a password, without an operator.
- Each reader has a page that lists their readings by year.
- A reader's works, readings and notes are theirs alone to change.
- A reader's page is private until they make it public.

## Non-goals

- Email addresses, password reset by email, CAPTCHA.
- A list, directory or search of readers. Following other readers.
- Works shared between readers.
- Admin accounts or a moderation page. Removal of an account is an operator command.
- Privacy per work or per reading. Visibility is one switch for the whole log.

## Anti-goals

- A note reaching anyone but its author.
- Anything in a private reader's log (their page, a work, a reading) reaching anyone else through a page, route, error, title or sitemap.
- A reader changing or deleting something another reader owns.
- The site being worth a spammer's time: a public page must not pass search ranking to its links.

## Approaches

Decided with Nat on 2026-12-26.

- Who can create an account. Anyone (picked). The alternatives were a one-time invite link from an existing reader, and open sign-up that waits for a reader's approval. Both keep every signed-in reader trusted; open sign-up does not, which is why the rest of this design separates readers.
- What replaces the shared list. No shared list, a page per reader (Nat's call).
- Who owns a work. Each reader has their own works (picked). The alternative kept one shared work per title, edited only by whoever added it, which would put one reader's reading on a work a stranger controls.
- Who can see a reader's page. Each reader chooses, starting private (picked). The alternatives were always public and always private.

## What people see

In this document a work is one entry in a reader's log: a book, paper or fic with its details and that reader's readings of it.

Header: signed out, "Sign in" and "Sign up". Signed in, "My log", "Add" and "Account".

Home page `/`: signed out, a short welcome that says what the site is, with links to sign up and sign in. Signed in, it goes to the reader's own page.

Sign-up page `/signup`: a name, a password and the password again. On success the reader is signed in and lands on their own, empty page. A signed-in reader who opens it is sent to their own page.

Reader page `/readers/<name>`: the list the home page had, for one reader.

```
Ada's reading log

Reading now
  Piranesi - Susanna Clarke                    book

2026
  The Dispossessed - Ursula K. Le Guin         book    Dec 3
  Attention Is All You Need - Vaswani et al.   paper   Nov 20
```

- "Reading now" on top, then one section per year of the finish date, newest first. The kind filter stays; the reader filter and the reader column go.
- An empty log says so, and for its owner links to "Add".

Work page `/works/<id>`: the work's details and its owner's readings. Its owner also sees their notes and the forms the page has today: add a reading, edit dates, write and edit notes, edit details, and delete a reading. Deleting the last reading still removes the work; there is no separate way to delete a work. Nobody else sees notes or forms.

Account page adds two things:

- Visibility. "Your reading log is private. Only you can see it." with a button to make it public, or "Your reading log is public at <address>." with a button to make it private.
- Delete account. Asks for the password, then removes the reader with their works, readings, notes and sessions, and returns to the home page signed out.

## Rules

- Names are 2 to 30 characters from `A-Z`, `a-z`, `0-9`, hyphen and underscore, unique ignoring case. A name is shown as typed; its address uses lower case.
- Passwords are 12 to 1000 characters, as today.
- A work belongs to one reader. A reading belongs to its work's reader, and the database enforces that.
- "A work exists once" now means once per reader: adding a work that matches one of the reader's own (kind, title, author, ignoring case) adds a reading to it, and editing a work into a match with another of the reader's own merges the two.
- Only a work's owner can add readings or notes to it, edit it or delete it.
- A private reader's page and works answer 404 to everyone but that reader, signed in or not. A public reader's page and works are readable by anyone.
- Notes are read from the database only for their author.
- Reader pages and work pages are marked `noindex`, links on works carry `rel="nofollow ugc noopener noreferrer"`, and neither appears in the sitemap.
- Sign-up is limited to five attempts per address per hour, using a separate in-memory limiter with a one-hour window. Count each attempt that passes the cheap field checks before checking name availability or hashing the password, whether or not it creates an account. Do not reset the count on success.

## Existing data

The migration must keep what is already there.

- Every existing reader becomes public, because their readings were public until now. New readers start private.
- A work that several readers have read becomes one work per reader. The reader whose reading was logged first (earliest `created_at`, then lowest reading id) keeps the work and its address; each other reader gets a copy with a new address. Each reader keeps their own readings and notes.
- An existing name that does not fit the new name rule keeps working, including its page address.
- Old addresses with `?reader=` are not redirected. The site has been up for a day and the home page ignores those parameters.

## Operator commands

- `set-password <name>` stays: it creates a reader or replaces a forgotten password. A new name must fit the name rule, and a reader it creates starts private.
- `delete-reader <name>` is new and bundled into the image the same way. It removes the reader and everything they own, and prints what it removed.

## Calls made without Nat

These follow from the decisions above but Nat did not make them.

- The address `/readers/<name>` and the name rule, including plain ASCII only, which keeps lookalike names to a minimum.
- The home page behavior, and no page that lists readers.
- Notes visible only to their author, also on a public page.
- Account deletion and the `delete-reader` command.
- Existing readers becoming public in the migration, which reader keeps a shared work's address, and no redirect for old `?reader=` addresses.
- `noindex` on reader and work pages.
- The sign-up limit, and asking for the password twice because there is no reset by email.
- The site is renamed from "Nat and Mel's Reading Log" to "Reading Log", with the description "Keep a log of what you read: books, papers and fanfic." A reader's page is titled "<name>'s reading log".

## Limits to know about

- A forgotten password can only be reset by an operator with `set-password`.
- Anyone can take any free name, including one that looks like someone else's.
- There is no moderation page. A spam account is removed with `delete-reader`.

## Left to the builder

- Table and column names, page layout, component split, and how the database enforces that a reading belongs to its work's reader.
- Tests: Vitest against a real Postgres for the library code and the data migration, Playwright for sign-up, visibility, ownership and account deletion. Tests of behavior this design removes (the shared list, the reader filter, one reader adding a reading to another's work, any reader editing any work) are replaced by tests of the new behavior.
- README and AGENTS.md updates.
