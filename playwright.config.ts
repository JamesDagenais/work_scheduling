import { defineConfig, devices } from "@playwright/test";

// The e2e tests open dist/Dienstplaner.html directly from disk (file://),
// exactly like the manager will on the laptop. Run `npm run test:e2e`.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1500, height: 900 },
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
  },
});
