import { defineConfig, devices } from "@playwright/test"

const port = process.env.PLAYWRIGHT_PORT || "18081"
const baseURL = `http://localhost:${port}`
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
// The sink in e2e/mail.ts listens here.
const smtpPort = process.env.PLAYWRIGHT_SMTP_PORT || "18025"
// The fake catalogs in e2e/catalogs.ts listen here.
const catalogs = `http://127.0.0.1:${process.env.PLAYWRIGHT_CATALOG_PORT || "18090"}`

export default defineConfig({
  testDir: "./e2e",
  // The specs share one database, so they take turns.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    launchOptions: executablePath ? { executablePath } : {},
    // CI uploads these, so a failure there can be read without a rerun.
    trace: process.env.CI ? "retain-on-failure" : "off",
  },
  webServer: {
    command: "pnpm start",
    url: `${baseURL}/healthz`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      PORT: port,
      NEXT_TELEMETRY_DISABLED: "1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: smtpPort,
      SMTP_REQUIRE_TLS: "false",
      EMAIL_FROM: "Reading Log <reading@example.com>",
      OPEN_LIBRARY_URL: catalogs,
      CROSSREF_URL: catalogs,
      OPENALEX_API_KEY: "",
      GEMINI_API_KEY: "",
    },
  },
})
