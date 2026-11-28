import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    headless: true,
    viewport: { width: 1440, height: 900 },
    // Chromium déjà installé ailleurs (ex. version différente de celle de Playwright)
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined },
  },
  reporter: [["list"]],
});
