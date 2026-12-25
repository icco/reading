import { deleteNote, updateNote } from "@/app/works/actions"
import { formatMoment } from "@/lib/format"
import type { Note } from "@/lib/notes"
import { site } from "@/lib/site"

import { ActionForm } from "./ActionForm"
import { Field } from "./Field"
import { Markdown } from "./Markdown"
import { SubmitButton } from "./SubmitButton"

export function NoteItem({ note, own }: { note: Note; own: boolean }) {
  return (
    <article className="rounded-box bg-base-200 p-3">
      <Markdown>{note.body}</Markdown>
      <p className="mt-2 text-xs opacity-70">
        <time dateTime={note.createdAt.toISOString()}>
          {formatMoment(note.createdAt, site.timeZone)}
        </time>
      </p>
      {own && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer">Edit note</summary>
          <ActionForm action={updateNote} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="noteId" value={note.id} />
            <Field label="Your note">
              <textarea
                name="body"
                required
                maxLength={20000}
                rows={6}
                defaultValue={note.body}
                className="textarea w-full"
              />
            </Field>
            <div>
              <SubmitButton className="btn btn-primary btn-sm">
                Save changes
              </SubmitButton>
            </div>
          </ActionForm>
          <form action={deleteNote} className="mt-3">
            <input type="hidden" name="noteId" value={note.id} />
            <SubmitButton className="btn btn-error btn-sm">
              Delete note
            </SubmitButton>
          </form>
        </details>
      )}
    </article>
  )
}
