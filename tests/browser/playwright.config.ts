// The page in Chromium. A spec sets a small window itself where it matters.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  testIgnore: "ui-baseline.spec.ts",
  timeout: 30_000,
  forbidOnly: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", trace: "off" },
  webServer: { command: "node server.mjs", url: "http://localhost:4173/console/", reuseExistingServer: false },
  projects: [
    // PW_CHROMIUM: a Chromium already on the machine, for a run without the download (CI downloads its own).
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {} } },
  ],
});
