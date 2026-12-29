import { deleteEntry, updateEntry } from "@/app/readers/[name]/actions"
import type { Entry as PublicEntry, OwnEntry } from "@/lib/entries"
import { describeDates, formatDay } from "@/lib/format"
import { valuesOfEntry } from "@/lib/work-form"

import { Markdown } from "./Markdown"
import { SubmitButton } from "./SubmitButton"
import { WorkFacts } from "./WorkFacts"
import { WorkForm } from "./WorkForm"

function Notes({ children }: { children: string }) {
  if (!children) return null
  return (
    <article className="rounded-box bg-base-200 p-3">
      <Markdown>{children}</Markdown>
    </article>
  )
}

function OwnerTools({ entry }: { entry: OwnEntry }) {
  return (
    <>
      <Notes>{entry.notes}</Notes>
      <WorkForm
        action={updateEntry}
        initial={valuesOfEntry(entry)}
        submitLabel="Save"
        entryId={entry.id}
        summary="Edit"
      />
      <details>
        <summary className="cursor-pointer">Delete</summary>
        <form action={deleteEntry} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="entryId" value={entry.id} />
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

// An entry with notes is the viewer's own, from listOwnEntries. Anyone else's
// has publicNotes.
export function Entry({ entry }: { entry: PublicEntry | OwnEntry }) {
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
          {"notes" in entry ? (
            <OwnerTools entry={entry} />
          ) : (
            <Notes>{entry.publicNotes}</Notes>
          )}
        </div>
      </details>
    </li>
  )
}
