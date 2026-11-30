// Root-level files only (vitest.config.ts, commitlint config …). Each workspace
// lints itself with its own eslint.config.js.
import { base, node } from "@kharcha/config/eslint";

export default [{ ignores: ["apps/**", "packages/**", "scripts/**"] }, ...base, ...node];
