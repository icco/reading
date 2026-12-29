# API

JSON over HTTPS at `https://reading.natwelch.com/api/v1`. Make a key on the [Account page](https://reading.natwelch.com/account) and send it with every request:

```sh
curl -H "Authorization: Bearer $READING_KEY" https://reading.natwelch.com/api/v1/entries
```

| Request                       | Key            | Answer                                                               |
| ----------------------------- | -------------- | -------------------------------------------------------------------- |
| `GET /entries`                | Any            | `{"entries": [...]}`, your own log, unfinished first then newest     |
| `POST /entries`               | Read and write | `201` with the new entry                                             |
| `GET /entries/{id}`           | Any            | The entry                                                            |
| `PATCH /entries/{id}`         | Read and write | The changed entry                                                    |
| `DELETE /entries/{id}`        | Read and write | `204`                                                                |
| `GET /readers/{name}/entries` | Any            | `{"reader": {"name": ...}, "entries": [...]}`, a reader's public log |

## Entries

```json
{
  "id": 42,
  "title": "The Dispossessed",
  "creators": "Ursula K. Le Guin",
  "url": null,
  "isbn": "9780061054884",
  "venue": null,
  "doi": null,
  "fandom": null,
  "wordCount": null,
  "startedOn": "2026-02-01",
  "finishedOn": "2026-03-05",
  "notes": "**Anarres** is cold.",
  "notesPublic": false
}
```

- Only `title` is required. In a `PATCH`, a field left out keeps its value and `null` empties it.
- Dates are `YYYY-MM-DD`. An entry without `finishedOn` is being read now.
- `notes` is Markdown. `notesPublic` shows it to whoever may see the log.
- In a log read by name, a private note is an empty `notes` and there is no `notesPublic`.

```sh
curl -X POST -H "Authorization: Bearer $READING_KEY" -H "Content-Type: application/json" \
  -d '{"title": "Kindred", "creators": "Octavia E. Butler", "finishedOn": "2026-12-03"}' \
  https://reading.natwelch.com/api/v1/entries
```

## Errors

An error is `{"error": "..."}` with one of these statuses:

- `400`: the body breaks a rule, which the error names, or is over 1 MB.
- `401`: the key is missing, wrong or revoked.
- `403`: the key is read-only.
- `404`: there is no such entry of yours, or no such public log.
- `429`: more than 300 requests in five minutes from one reader, over all of their keys.
