import { addNote, deleteEntry, updateEntry } from "@/app/readers/[name]/actions"
import { describeDates, formatDay } from "@/lib/format"
import type { Note } from "@/lib/notes"
import { valuesOfEntry } from "@/lib/work-form"
import type { LogEntry } from "@/lib/works"

import { ActionForm } from "./ActionForm"
import { Field } from "./Field"
import { NoteItem } from "./NoteItem"
import { SubmitButton } from "./SubmitButton"
import { WorkFacts } from "./WorkFacts"
import { WorkForm } from "./WorkForm"

function OwnerTools({ entry, notes }: { entry: LogEntry; notes: Note[] }) {
  return (
    <>
      {notes.map((note) => (
        <NoteItem key={note.id} note={note} />
      ))}
      <details>
        <summary className="cursor-pointer">Add a note</summary>
        <ActionForm action={addNote} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="readingId" value={entry.readingId} />
          <Field
            label="New note"
            hint="Markdown works. Only you can see your notes."
          >
            <textarea
              name="body"
              required
              maxLength={20000}
              rows={6}
              className="textarea w-full"
            />
          </Field>
          <div>
            <SubmitButton className="btn btn-primary btn-sm">
              Save note
            </SubmitButton>
          </div>
        </ActionForm>
      </details>
      <details>
        <summary className="cursor-pointer">Edit</summary>
        <WorkForm
          action={updateEntry}
          initial={valuesOfEntry(entry)}
          submitLabel="Save"
          workId={entry.workId}
        />
      </details>
      <details>
        <summary className="cursor-pointer">Delete</summary>
        <form action={deleteEntry} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="workId" value={entry.workId} />
          <p>This also removes your notes on it.</p>
          <div>
            <SubmitButton className="btn btn-error btn-sm">
              Delete entry
            </SubmitButton>
          </div>
        </form>
      </details>
    </>
  )
}

export function Entry({
  entry,
  notes,
}: {
  entry: LogEntry
  // null for everyone but the log's owner: notes are only loaded for them.
  notes: Note[] | null
}) {
  return (
    <li className="border-b border-base-200">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
          <span className="min-w-0 flex-1 basis-64">
            <span className="text-link hover:underline">{entry.title}</span>
            {entry.creators && (
              <span className="ml-2 opacity-70">{entry.creators}</span>
            )}
          </span>
          {entry.finishedOn && (
            <time dateTime={entry.finishedOn} className="text-sm tabular-nums">
              {formatDay(entry.finishedOn)}
            </time>
          )}
        </summary>
        <div className="flex flex-col gap-3 pt-1 pb-6 text-sm">
          <p>{describeDates(entry)}</p>
          <WorkFacts work={entry} />
          {notes && <OwnerTools entry={entry} notes={notes} />}
        </div>
      </details>
    </li>
  )
}
