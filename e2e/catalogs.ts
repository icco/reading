import { createServer, type Server } from "node:http"
import { setTimeout } from "node:timers/promises"

import { test as base } from "@playwright/test"

import crossref from "../src/lib/lookup/fixtures/crossref.json" with { type: "json" }
import openlibrary from "../src/lib/lookup/fixtures/openlibrary.json" with { type: "json" }

// The test server asks these instead of Open Library and Crossref.
export const CATALOG_PORT = Number(process.env.PLAYWRIGHT_CATALOG_PORT || 18090)

export const SLOW_MS = 1500

const books: Record<string, { delay?: number; body: unknown }> = {
  "the dispossessed": { body: openlibrary },
  earthsea: {
    body: {
      docs: [
        { key: "/works/OL4W", title: "A Wizard of Earthsea" },
        { key: "/works/OL5W", title: "Tales from Earthsea" },
      ],
    },
  },
  "dune slow": {
    delay: SLOW_MS,
    body: { docs: [{ key: "/works/OL2W", title: "Slow Dune" }] },
  },
  "dune fast": {
    body: { docs: [{ key: "/works/OL3W", title: "Fast Dune" }] },
  },
}

const papers: Record<string, unknown> = {
  "attention is all you need": crossref,
}

function startCatalogs(port: number): Promise<Server> {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")
    let body: unknown = {}
    if (url.pathname === "/search.json") {
      const found = books[url.searchParams.get("q") ?? ""]
      if (found?.delay) await setTimeout(found.delay)
      body = found?.body ?? { docs: [] }
    } else if (url.pathname === "/works") {
      const query = url.searchParams.get("query.bibliographic") ?? ""
      body = papers[query] ?? { message: { items: [] } }
    }
    response.writeHead(200, { "content-type": "application/json" })
    response.end(JSON.stringify(body))
  })
  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () => resolve(server))
  )
}

export const test = base.extend<object, { catalogs: Server }>({
  catalogs: [
    async ({}, use) => {
      const server = await startCatalogs(CATALOG_PORT)
      await use(server)
      await new Promise((resolve) => server.close(resolve))
    },
    { scope: "worker", auto: true },
  ],
})
