import { addNote, deleteReading, updateReading } from "@/app/works/actions"
import { describeDates } from "@/lib/format"
import type { Note } from "@/lib/notes"
import type { WorkReading } from "@/lib/works"

import { ActionForm } from "./ActionForm"
import { DateFields } from "./DateFields"
import { Field } from "./Field"
import { NoteItem } from "./NoteItem"
import { SubmitButton } from "./SubmitButton"

export function ReadingItem({
  reading,
  notes,
  own,
  only,
}: {
  reading: WorkReading
  // null for visitors: notes are only loaded for a signed-in reader.
  notes: Note[] | null
  own: boolean
  only: boolean
}) {
  return (
    <li className="border-b border-base-200 py-3">
      <p>
        <span className="font-medium">{reading.reader}</span>{" "}
        <span className="opacity-80">{describeDates(reading)}</span>
      </p>
      {notes && notes.length > 0 && (
        <div className="mt-3 flex flex-col gap-3">
          {notes.map((note) => (
            <NoteItem key={note.id} note={note} own={own} />
          ))}
        </div>
      )}
      {own && (
        <div className="mt-3 flex flex-col gap-2 text-sm">
          <details>
            <summary className="cursor-pointer">Add a note</summary>
            <ActionForm action={addNote} className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="readingId" value={reading.id} />
              <Field
                label="New note"
                hint="Markdown works. Only signed-in readers see notes."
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
            <summary className="cursor-pointer">Edit dates</summary>
            <ActionForm
              action={updateReading}
              className="mt-3 flex flex-col gap-4"
            >
              <input type="hidden" name="readingId" value={reading.id} />
              <DateFields
                startedOn={reading.startedOn ?? ""}
                finishedOn={reading.finishedOn ?? ""}
              />
              <div>
                <SubmitButton className="btn btn-primary btn-sm">
                  Save dates
                </SubmitButton>
              </div>
            </ActionForm>
          </details>
          <details>
            <summary className="cursor-pointer">Delete</summary>
            <form action={deleteReading} className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="readingId" value={reading.id} />
              <p>
                This also removes your notes on it.
                {only && " Nobody else has read this, so the entry goes too."}
              </p>
              <div>
                <SubmitButton className="btn btn-error btn-sm">
                  Delete reading
                </SubmitButton>
              </div>
            </form>
          </details>
        </div>
      )}
    </li>
  )
}
