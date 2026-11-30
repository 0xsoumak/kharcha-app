// Tiny helpers shared by the `pnpm kharcha:*` commands. Scripts run directly
// with Node's built-in TypeScript type stripping, so no build step or tsx.
import { parseArgs, type ParseArgsConfig } from "node:util";

export type Env = "prod" | "dev";

export function parseEnv(value: string | undefined): Env {
  if (value === "prod" || value === "dev") return value;
  fail(`--env must be "prod" or "dev" (got ${value === undefined ? "nothing" : `"${value}"`})`);
}

export function cliArgs<T extends NonNullable<ParseArgsConfig["options"]>>(options: T) {
  // pnpm forwards a literal "--" when called as `pnpm kharcha:x -- --flag`.
  const args = process.argv.slice(2).filter((a) => a !== "--");
  return parseArgs({ args, options, strict: true, allowPositionals: false }).values;
}

export function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

export function notYet(command: string, phase: string): never {
  fail(`${command} is not implemented yet — it lands in ${phase} (see plan.md).`);
}
