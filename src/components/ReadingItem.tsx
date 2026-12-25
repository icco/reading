import { deleteReading, updateReading } from "@/app/works/actions"
import { describeDates } from "@/lib/format"
import type { WorkReading } from "@/lib/works"

import { ActionForm } from "./ActionForm"
import { DateFields } from "./DateFields"
import { SubmitButton } from "./SubmitButton"

export function ReadingItem({
  reading,
  own,
  only,
}: {
  reading: WorkReading
  own: boolean
  only: boolean
}) {
  return (
    <li className="border-b border-base-200 py-3">
      <p>
        <span className="font-medium">{reading.reader}</span>{" "}
        <span className="opacity-80">{describeDates(reading)}</span>
      </p>
      {own && (
        <div className="mt-2 flex flex-col gap-2 text-sm">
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
