import type { ComponentProps } from "react"

import { Field } from "./Field"

export function NotesField(props: ComponentProps<"textarea">) {
  return (
    <Field label="Notes" hint="Markdown works.">
      <textarea
        name="notes"
        maxLength={20000}
        rows={4}
        className="textarea w-full"
        {...props}
      />
    </Field>
  )
}

export function NotesPublicField(props: ComponentProps<"input">) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        name="notesPublic"
        value="true"
        className="checkbox checkbox-sm"
        {...props}
      />
      Show this note on my public log. Otherwise only I can see it.
    </label>
  )
}
