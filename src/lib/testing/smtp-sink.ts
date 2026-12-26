import type { AddressInfo } from "node:net"

import { simpleParser } from "mailparser"
import { SMTPServer } from "smtp-server"

export interface Received {
  to: string
  from: string
  subject: string
  text: string
}

export interface Sink {
  port: number
  next(to: string, timeoutMs?: number): Promise<Received>
  count(): number
  stop(): Promise<void>
  start(): Promise<void>
}

const POLL_MS = 25

// A mail server for tests. It takes any message without a sign-in, offers no
// STARTTLS, and keeps what it was sent.
export async function startSink(port = 0): Promise<Sink> {
  const unread: Received[] = []
  let received = 0
  let server: SMTPServer | null = null
  let bound = port

  function listen(): Promise<void> {
    const next = new SMTPServer({
      authOptional: true,
      disabledCommands: ["AUTH", "STARTTLS"],
      logger: false,
      onData(stream, session, done) {
        simpleParser(stream).then((mail) => {
          for (const recipient of session.envelope.rcptTo) {
            unread.push({
              to: recipient.address,
              from: mail.from?.text ?? "",
              subject: mail.subject ?? "",
              text: mail.text ?? "",
            })
            received += 1
          }
          done()
        }, done)
      },
    })
    return new Promise((resolve, reject) => {
      next.once("error", reject)
      next.listen(bound, "127.0.0.1", () => {
        next.removeListener("error", reject)
        bound = (next.server.address() as AddressInfo).port
        server = next
        resolve()
      })
    })
  }

  const sink: Sink = {
    get port() {
      return bound
    },
    async next(to, timeoutMs = 5000) {
      const wanted = to.toLowerCase()
      const deadline = Date.now() + timeoutMs
      for (;;) {
        const index = unread.findIndex(
          (message) => message.to.toLowerCase() === wanted
        )
        if (index >= 0) return unread.splice(index, 1)[0]
        if (Date.now() >= deadline) throw new Error(`No message to ${to}`)
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
      }
    },
    count: () => received,
    stop() {
      const running = server
      server = null
      if (!running) return Promise.resolve()
      return new Promise((resolve) => running.close(() => resolve()))
    },
    start: () => (server ? Promise.resolve() : listen()),
  }
  await listen()
  return sink
}
