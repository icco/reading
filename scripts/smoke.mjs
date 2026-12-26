import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { setTimeout } from "node:timers/promises"

import { JSDOM } from "jsdom"

// Set SMOKE_BASE_URL to test a running Docker container instead, one started
// without mail settings: the checks expect sign-up to be closed.
const external = process.env.SMOKE_BASE_URL
const port = process.env.SMOKE_PORT || "18080"
const base = external || `http://127.0.0.1:${port}`
const server = external
  ? null
  : spawn(process.execPath, ["scripts/start.mjs"], {
      stdio: "inherit",
      // Mail is off here, so sign-up is closed.
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: port,
        SMTP_HOST: "",
      },
    })
const exited = server ? once(server, "exit") : null

try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server && server.exitCode !== null)
      throw new Error("Production server exited before readiness")
    try {
      const response = await fetch(`${base}/healthz`, {
        signal: AbortSignal.timeout(1000),
      })
      if (response.ok) {
        ready = true
        break
      }
    } catch {
      /* Wait for startup. */
    }
    await setTimeout(500)
  }
  assert.ok(ready, "Production server becomes ready")
  const home = await fetch(base)
  assert.equal(home.status, 200)
  assert.equal(home.headers.get("x-powered-by"), null)
  assert.equal(home.headers.get("x-content-type-options"), "nosniff")
  const csp = home.headers.get("content-security-policy") || ""
  assert.match(csp, /frame-ancestors 'none'/)
  assert.match(
    csp,
    /img-src 'self' data: blob: https:\/\/covers\.openlibrary\.org https:\/\/archive\.org https:\/\/\*\.us\.archive\.org;/,
    "Pages may show Open Library covers"
  )
  const scriptSrc = csp.match(/script-src ([^;]+)/)?.[1] || ""
  assert.doesNotMatch(scriptSrc, /unsafe-inline|unsafe-eval/)
  const nonce = scriptSrc.match(/'nonce-([^']+)'/)?.[1]
  assert.ok(nonce, "script-src carries a per-request nonce")
  const document = new JSDOM(await home.text()).window.document
  for (const script of document.querySelectorAll("script")) {
    assert.equal(script.getAttribute("nonce"), nonce, "Every script is nonced")
  }
  const again = await fetch(base)
  const againNonce = again.headers
    .get("content-security-policy")
    ?.match(/script-src [^;]*'nonce-([^']+)'/)?.[1]
  assert.ok(againNonce, "Second response carries a nonce")
  assert.notEqual(againNonce, nonce, "Nonce changes per request")
  for (const path of ["/healthz-extra", "/iconXsvg", "/_next/staticky"]) {
    const lookalike = await fetch(new URL(path, base))
    assert.match(
      lookalike.headers.get("content-security-policy") || "",
      /nonce-/,
      `${path} is not excluded from the proxy`
    )
  }
  const prefetch = await fetch(base, {
    headers: { "Next-Router-Prefetch": "1" },
  })
  assert.match(
    prefetch.headers.get("content-security-policy") || "",
    /script-src [^;]*'nonce-/,
    "A prefetch header alone still gets the nonce policy"
  )
  const assetPolicy =
    "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  const staticAsset = document
    .querySelector('script[src^="/_next/static/"]')
    ?.getAttribute("src")
  assert.ok(staticAsset, "Home page loads a static bundle")
  for (const asset of [
    staticAsset,
    "/_next/static/missing.js",
    "/favicon.ico",
  ]) {
    assert.equal(
      (await fetch(new URL(asset, base))).headers.get(
        "content-security-policy"
      ),
      assetPolicy,
      `${asset} gets the asset policy`
    )
  }
  for (const skipped of ["/healthz", "/icon.svg", "/_next/image"]) {
    assert.equal(
      (await fetch(new URL(skipped, base))).headers.get(
        "content-security-policy"
      ),
      null,
      `${skipped} skips the proxy`
    )
  }
  assert.ok(document.querySelector("h1"))
  assert.equal(document.querySelectorAll("main").length, 1)
  assert.ok(document.querySelector('main#main[tabindex="-1"]'))
  assert.ok(document.querySelector('header a[aria-label$=" home"] svg'))
  assert.ok(document.querySelector('header input[type="checkbox"]'))
  assert.ok(document.querySelector('footer a[title="Source Code"]'))
  assert.match(document.querySelector("footer").textContent, /Nat Welch/)
  for (const theme of ["light", "dark"]) {
    const themed = await fetch(base, { headers: { cookie: `theme=${theme}` } })
    assert.equal(themed.status, 200)
    const themedDom = new JSDOM(await themed.text(), {
      url: base,
      runScripts: "outside-only",
      pretendToBeVisual: true,
    })
    themedDom.window.document.cookie = `theme=${theme}`
    // Run only the pre-hydration theme script, not Next.js bootstrap scripts.
    const themeScript = Array.from(
      themedDom.window.document.querySelectorAll("script")
    ).find((script) => script.textContent.includes('"data-theme"'))
    assert.ok(themeScript, "Theme initialization is included in the response")
    themedDom.window.eval(themeScript.textContent)
    assert.equal(
      themedDom.window.document.documentElement.getAttribute("data-theme"),
      theme,
      `The saved ${theme} preference is applied before hydration`
    )
    themedDom.window.close()
  }
  const health = await fetch(`${base}/healthz`)
  assert.deepEqual(await health.json(), { status: "ok" })
  const lookup = await fetch(`${base}/add/lookup?q=dune`)
  assert.equal(lookup.status, 401, "A lookup needs a signed-in reader")
  assert.equal(lookup.headers.get("cache-control"), "private, no-store")
  const crossSite = await fetch(`${base}/add/lookup?q=dune`, {
    headers: { "Sec-Fetch-Site": "cross-site" },
  })
  assert.equal(crossSite.status, 403, "Another site cannot start a lookup")
  assert.equal(health.headers.get("cache-control"), "no-store")
  const robots = await fetch(`${base}/robots.txt`)
  assert.equal(robots.status, 200)
  assert.match(await robots.text(), /Sitemap: https:\/\//)
  const sitemap = await fetch(`${base}/sitemap.xml`)
  assert.equal(sitemap.status, 200)
  assert.match(await sitemap.text(), /<urlset/)
  assert.equal((await fetch(`${base}/icon.svg`)).status, 200)
  const missing = await fetch(`${base}/this-page-does-not-exist`)
  assert.equal(missing.status, 404)
  const missingDocument = new JSDOM(await missing.text()).window.document
  assert.equal(missingDocument.querySelectorAll("main").length, 1)
  assert.ok(missingDocument.querySelector("header"))
  assert.ok(missingDocument.querySelector("footer"))
  const signUp = await fetch(`${base}/signup`)
  assert.equal(signUp.status, 200)
  const signUpDocument = new JSDOM(await signUp.text()).window.document
  assert.match(
    signUpDocument.querySelector("main").textContent,
    /Sign-up is closed for now/,
    "Sign-up is closed without mail settings"
  )
  assert.equal(signUpDocument.querySelector("main form"), null)
  for (const path of ["/confirm", "/confirm?token=nope", "/confirm?token="]) {
    const dead = await fetch(new URL(path, base))
    assert.equal(dead.status, 200)
    const deadDocument = new JSDOM(await dead.text()).window.document
    assert.match(
      deadDocument.querySelector("main").textContent,
      /This link no longer works/,
      `${path} says its link no longer works`
    )
    assert.equal(deadDocument.querySelector("main form"), null)
    assert.equal(
      deadDocument
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content"),
      "noindex"
    )
    assert.equal(
      deadDocument
        .querySelector('meta[name="referrer"]')
        ?.getAttribute("content"),
      "no-referrer"
    )
  }
  const forgot = await fetch(`${base}/login/forgot`)
  assert.equal(forgot.status, 200)
  const forgotDocument = new JSDOM(await forgot.text()).window.document
  assert.match(
    forgotDocument.querySelector("main").textContent,
    /Password reset is not available for now/,
    "Password reset is closed without mail settings"
  )
  assert.equal(forgotDocument.querySelector("main form"), null)
  assert.equal(
    forgotDocument
      .querySelector('meta[name="robots"]')
      ?.getAttribute("content"),
    "noindex"
  )
  for (const path of ["/reset", "/reset?token=nope", "/reset?token="]) {
    const dead = await fetch(new URL(path, base))
    assert.equal(dead.status, 200)
    const deadDocument = new JSDOM(await dead.text()).window.document
    assert.match(
      deadDocument.querySelector("main").textContent,
      /This link no longer works/,
      `${path} says its link no longer works`
    )
    assert.equal(deadDocument.querySelector("main form"), null)
    assert.equal(
      deadDocument
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content"),
      "noindex"
    )
    assert.equal(
      deadDocument
        .querySelector('meta[name="referrer"]')
        ?.getAttribute("content"),
      "no-referrer"
    )
  }
  if (!external) {
    // The image ships this bundle; it must load without the repository around it.
    const cli = spawnSync(process.execPath, [
      ".next/standalone/delete-reader.mjs",
    ])
    assert.equal(cli.status, 1, "delete-reader exits 1 without a name")
    assert.ok(
      String(cli.stderr).startsWith("Usage: delete-reader <name>"),
      "delete-reader prints its usage"
    )
  }
  console.log("Production smoke checks passed.")
} finally {
  if (server && server.exitCode === null) {
    server.kill("SIGTERM")
    const forceKill = globalThis.setTimeout(() => server.kill("SIGKILL"), 5000)
    await exited
    globalThis.clearTimeout(forceKill)
  }
}
