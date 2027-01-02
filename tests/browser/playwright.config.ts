// The page in Chromium; the few tests named @webkit also in WebKit, the engine of an iPhone (CON-549). A spec sets a small window itself where it matters.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  testIgnore: "ui-baseline.spec.ts",
  timeout: 30_000,
  forbidOnly: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", trace: "off" },
  webServer: [["4173", "new"], ["4174", "old"]].map(([port, v]) => ({ command: "node server.mjs", url: `http://localhost:${port}/console/`, reuseExistingServer: false, env: { APP_PORT: port, UI_SOURCE: `${process.cwd()}/diag/${v}` } })),
  projects: [
    // PW_CHROMIUM: a Chromium already on the machine, for a run without the download (CI downloads its own).
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {} } },
    { name: "webkit", grep: /@webkit/, use: { ...devices["Desktop Safari"] } },
  ],
});
