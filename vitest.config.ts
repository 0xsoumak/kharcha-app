import { defineConfig } from "vitest/config";

// One Vitest run for the whole workspace: every app/package is a project.
// Packages that need a different environment (jsdom, Workers pool) add their
// own vitest.config.ts, which Vitest picks up automatically.
export default defineConfig({
  test: {
    projects: ["apps/*", "packages/*", "scripts"],
    passWithNoTests: true,
  },
});
