import { defineConfig } from "drizzle-kit";

// Generates SQL migrations from src/schema. They're applied with Wrangler
// (`pnpm db:migrate`, and by the deploy pipeline), which
// tracks them in the d1_migrations table.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/index.ts",
  out: "./migrations",
});
