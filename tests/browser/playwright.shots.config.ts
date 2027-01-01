// The product pictures of Console (docs/CONSOLE-UI.md, "Product pictures"). Runs in ui-test.yml, never in the functional tests.
import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

const launchOptions = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};

export default defineConfig({
  ...base,
  testMatch: "console-shots.capture.ts",
  testIgnore: [],
  timeout: 45_000,
  expect: { timeout: 12_000 },
  outputDir: "test-results-shots",
  use: { ...base.use, baseURL: "http://mysite.localhost:4173", serviceWorkers: "block", timezoneId: "UTC" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, launchOptions } },
    { name: "iphone", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, launchOptions } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, launchOptions } },
  ],
});
