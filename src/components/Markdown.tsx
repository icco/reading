import ReactMarkdown from "react-markdown"

// react-markdown renders no raw HTML and drops unsafe link protocols.
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose prose-sm max-w-none">
      <ReactMarkdown>{children}</ReactMarkdown>
    </div>
  )
}
