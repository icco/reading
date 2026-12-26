import { defineConfig, devices } from "@playwright/test"

const port = process.env.PLAYWRIGHT_PORT || "18081"
const baseURL = `http://localhost:${port}`
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE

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
    env: { PORT: port, NEXT_TELEMETRY_DISABLED: "1" },
  },
})
