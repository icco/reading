import { Field } from "./Field"

export function DateFields({
  startedOn = "",
  finishedOn = "",
}: {
  startedOn?: string
  finishedOn?: string
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Started">
        <input
          type="date"
          name="startedOn"
          defaultValue={startedOn}
          min="1900-01-01"
          max="2100-12-31"
          className="input w-full"
        />
      </Field>
      <Field label="Finished" hint="Leave empty while you are still reading.">
        <input
          type="date"
          name="finishedOn"
          defaultValue={finishedOn}
          min="1900-01-01"
          max="2100-12-31"
          className="input w-full"
        />
      </Field>
    </div>
  )
}
