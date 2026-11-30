import { defineConfig } from "drizzle-kit";

// Generates SQL migrations from src/schema. They're applied with Wrangler
// (`pnpm db:migrate:local`, and by the deploy pipeline for remote), which
// tracks them in the d1_migrations table.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/index.ts",
  out: "./migrations",
});
