import type { ComponentProps } from "react"

import { Field } from "./Field"

export function NotesField(props: ComponentProps<"textarea">) {
  return (
    <Field label="Notes" hint="Markdown works. Only you can see your notes.">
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
