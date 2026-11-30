// End-to-end: the real Worker serving the built app against a throwaway D1
// (e2e/server.ts). Specs are *.e2e.ts so Vitest's *.test/*.spec glob skips them.
import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/fixtures";

const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.e2e\.ts/,
  // One database for the run: specs share it, so they run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    // Dates and money formatting as the app's users see them.
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.e2e\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: "e2e/.auth/dev.json" },
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.e2e\.ts/,
    },
  ],
  webServer: {
    command: CI ? "tsx e2e/server.ts" : "pnpm build && tsx e2e/server.ts",
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
  },
});
