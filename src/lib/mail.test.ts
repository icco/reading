import { afterEach, describe, expect, it } from "vitest"

import {
  confirmationMessage,
  confirmPath,
  errorCodes,
  type MailSettings,
  mailSettings,
  resetMessage,
  resetPath,
  sendMail,
  transportOptions,
} from "./mail"
import { type Sink, startSink } from "./testing/smtp-sink"

const from = "Reading Log <reading@example.com>"
const token = "A".repeat(43)

let sink: Sink | undefined

afterEach(async () => {
  await sink?.stop()
  sink = undefined
})

function settings(port: number, more: Partial<MailSettings> = {}) {
  return { host: "127.0.0.1", port, from, requireTls: false, ...more }
}

describe("mail settings", () => {
  it("are off without a host or a sender", () => {
    expect(mailSettings({})).toBeNull()
    expect(mailSettings({ SMTP_HOST: "mail.example.com" })).toBeNull()
    expect(mailSettings({ EMAIL_FROM: from })).toBeNull()
    expect(mailSettings({ SMTP_HOST: " ", EMAIL_FROM: from })).toBeNull()
  })

  it("come from the environment", () => {
    const env = { SMTP_HOST: "mail.example.com", EMAIL_FROM: from }
    expect(mailSettings(env)).toEqual({
      host: "mail.example.com",
      port: 587,
      user: undefined,
      password: undefined,
      from,
      requireTls: true,
    })
    expect(
      mailSettings({
        ...env,
        SMTP_PORT: "2525",
        SMTP_USER: "reading@example.com",
        SMTP_PASSWORD: "secret",
      })
    ).toMatchObject({
      port: 2525,
      user: "reading@example.com",
      password: "secret",
    })
    expect(mailSettings({ ...env, SMTP_PORT: "smtp" })?.port).toBe(587)
  })

  it("require an upgrade unless told exactly otherwise", () => {
    const env = { SMTP_HOST: "mail.example.com", EMAIL_FROM: from }
    expect(
      mailSettings({ ...env, SMTP_REQUIRE_TLS: "false" })?.requireTls
    ).toBe(false)
    for (const value of ["no", "0", "", "FALSE", "true"]) {
      expect(
        mailSettings({ ...env, SMTP_REQUIRE_TLS: value })?.requireTls,
        value
      ).toBe(true)
    }
  })
})

describe("the connection", () => {
  it("must upgrade, and gives up on a server that does not answer", () => {
    expect(transportOptions(settings(587, { requireTls: true }))).toEqual({
      host: "127.0.0.1",
      port: 587,
      secure: false,
      requireTLS: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
  })

  it("signs in only when a user is set", () => {
    expect(transportOptions(settings(587))).not.toHaveProperty("auth")
    expect(
      transportOptions(
        settings(587, { user: "reading@example.com", password: "secret" })
      ).auth
    ).toEqual({ user: "reading@example.com", pass: "secret" })
  })

  it("is encrypted from the start on port 465", () => {
    expect(transportOptions(settings(465)).secure).toBe(true)
  })
})

describe("the confirmation message", () => {
  it("names the reader and carries the link", () => {
    expect(confirmPath("tok")).toBe("/confirm?token=tok")
    expect(confirmationMessage("Ada", "tok")).toEqual({
      subject: "Confirm your email for Reading Log",
      text: [
        "Hello Ada,",
        "",
        "Confirm this address for your Reading Log account by opening this link:",
        "",
        "https://reading.natwelch.com/confirm?token=tok",
        "",
        "The link works for 24 hours. If you did not ask for this, ignore this message and nothing will happen.",
        "",
      ].join("\n"),
    })
  })
})

describe("the reset message", () => {
  it("names the reader and carries the link", () => {
    expect(resetPath("to k")).toBe("/reset?token=to%20k")
    expect(resetMessage("Ada", "tok")).toEqual({
      subject: "Reset your password for Reading Log",
      text: [
        "Hello Ada,",
        "",
        "Choose a new password for your Reading Log account by opening this link:",
        "",
        "https://reading.natwelch.com/reset?token=tok",
        "",
        "The link works for one hour. If you did not ask for this, ignore this message and your password stays as it is.",
        "",
      ].join("\n"),
    })
  })
})

describe("the codes of a mail error", () => {
  it("are all that is kept of it", () => {
    const refused = Object.assign(
      new Error("550 5.1.1 <ada@example.com>: Recipient address rejected"),
      {
        code: "EENVELOPE",
        responseCode: 550,
        command: "RCPT TO",
        response: "550 5.1.1 <ada@example.com>",
        rejected: ["ada@example.com"],
      }
    )
    expect(errorCodes(refused)).toBe(
      "code=EENVELOPE responseCode=550 command=RCPT TO"
    )
    expect(errorCodes(new Error("ada@example.com"))).toBe("unknown")
    expect(errorCodes("ada@example.com")).toBe("unknown")
  })

  it("are taken from what caused it when it has none of its own", () => {
    // A failed query is wrapped in an error whose message holds its values.
    const down = Object.assign(new Error("connect ECONNREFUSED"), {
      code: "ECONNREFUSED",
    })
    const wrapped = new Error("Failed query: select\nparams: ada@example.com", {
      cause: down,
    })
    expect(errorCodes(wrapped)).toBe("code=ECONNREFUSED")
    expect(
      errorCodes(new Error("outer", { cause: new Error("ada@example.com") }))
    ).toBe("unknown")
    expect(errorCodes(new Error("outer", { cause: "ada@example.com" }))).toBe(
      "unknown"
    )
  })
})

describe("sending", () => {
  it("delivers a message whole", async () => {
    sink = await startSink()
    const message = confirmationMessage("Ada", token)
    await sendMail(settings(sink.port), { to: "Ada@Example.com", ...message })
    const received = await sink.next("ada@example.com")
    // The mail library puts the domain in lower case and leaves the rest.
    expect(received.to).toBe("Ada@example.com")
    expect(received.from).toBe('"Reading Log" <reading@example.com>')
    expect(received.subject).toBe("Confirm your email for Reading Log")
    expect(received.text.trimEnd()).toBe(message.text.trimEnd())
    expect(received.text.split("\n")).toContain(
      `https://reading.natwelch.com/confirm?token=${token}`
    )
    expect(sink.count()).toBe(1)
  })

  it("sends nothing in the clear when the server cannot upgrade", async () => {
    sink = await startSink()
    await expect(
      sendMail(settings(sink.port, { requireTls: true }), {
        to: "ada@example.com",
        subject: "s",
        text: "t",
      })
    ).rejects.toThrow()
    expect(sink.count()).toBe(0)
  })

  it("fails, and does not hang, when no server is there", async () => {
    sink = await startSink()
    const port = sink.port
    await sink.stop()
    const started = Date.now()
    await expect(
      sendMail(settings(port), {
        to: "ada@example.com",
        subject: "s",
        text: "t",
      })
    ).rejects.toThrow()
    expect(Date.now() - started).toBeLessThan(15_000)
  })

  it("reaches a server that was stopped and started again", async () => {
    sink = await startSink()
    await sink.stop()
    await sink.start()
    await sendMail(settings(sink.port), {
      to: "ada@example.com",
      subject: "s",
      text: "t",
    })
    expect((await sink.next("ada@example.com")).subject).toBe("s")
  })
})

describe("a slow sink", () => {
  it("holds a message as long as it is told to", async () => {
    sink = await startSink()
    const message = { to: "ada@example.com", subject: "Hi", text: "Hello" }
    sink.delay(400)
    const started = Date.now()
    await sendMail(settings(sink.port), message)
    expect(Date.now() - started).toBeGreaterThanOrEqual(400)
    sink.delay(0)
    const again = Date.now()
    await sendMail(settings(sink.port), message)
    expect(Date.now() - again).toBeLessThan(400)
    expect(sink.count()).toBe(2)
  })
})

describe("the sink", () => {
  it("gives up waiting for a message that never comes", async () => {
    sink = await startSink()
    await expect(sink.next("nobody@example.com", 100)).rejects.toThrow(
      "No message to nobody@example.com"
    )
  })
})
