import ReactMarkdown, { type Components } from "react-markdown"

import { UNTRUSTED } from "@/lib/format"

const components: Components = {
  a: ({ href, title, children }) => (
    <a href={href} title={title} rel={UNTRUSTED}>
      {children}
    </a>
  ),
}

// react-markdown renders no raw HTML and drops unsafe link protocols. Images go
// as well: one could make a viewer's browser call this site as them.
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose prose-sm max-w-none">
      <ReactMarkdown components={components} disallowedElements={["img"]}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
