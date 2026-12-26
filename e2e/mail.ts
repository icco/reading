import { test as base } from "@playwright/test"

import { type Sink, startSink } from "../src/lib/testing/smtp-sink"

// The test server sends its mail here. Each test uses addresses of its own,
// because the mail limits count per address and the specs share one server.
export const SMTP_PORT = Number(process.env.PLAYWRIGHT_SMTP_PORT || 18025)

export const test = base.extend<object, { mail: Sink }>({
  mail: [
    async ({}, use) => {
      const sink = await startSink(SMTP_PORT)
      await use(sink)
      await sink.stop()
    },
    // Started for every test, also one that sends mail and never reads it.
    { scope: "worker", auto: true },
  ],
})

// The path of the first link in a message, to open on the server under test.
export function linkIn(text: string): string {
  const found = /https?:\/\/\S+/.exec(text)
  if (!found) throw new Error(`No link in: ${text}`)
  const url = new URL(found[0])
  return url.pathname + url.search
}
