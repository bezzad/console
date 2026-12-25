import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

const launchOptions = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {};

export default defineConfig({
  ...base,
  testMatch: "ui-baseline.spec.ts",
  testIgnore: [],
  timeout: 45_000,
  expect: { timeout: 12_000 },
  outputDir: process.env.UI_OUTPUT ?? "test-results-visual",
  use: { ...base.use, serviceWorkers: "block", timezoneId: "UTC" },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions } },
    { name: "chromium-mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, launchOptions } },
  ],
});
