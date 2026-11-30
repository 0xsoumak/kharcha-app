// Fails when src/schema has changes that no migration covers yet: runs
// `drizzle-kit generate` and checks it didn't have to write anything.
import { execSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";

const list = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: "utf8" }).sort() : [];

const before = list("migrations");
execSync("pnpm exec drizzle-kit generate", { stdio: "inherit" });
const added = list("migrations").filter((f) => !before.includes(f));

if (added.length) {
  console.error(
    `\n✖ Schema and migrations are out of sync. drizzle-kit generated:\n  ${added.join("\n  ")}\n` +
      "Review and commit them (pnpm db:generate).",
  );
  process.exit(1);
}
console.log("✓ Migrations match the schema.");
