// Shared ESLint flat config. Each workspace has an eslint.config.js that picks
// the presets it needs:  export default [...base, ...react];
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export const ignores = {
  ignores: [
    "**/node_modules/**",
    "**/build/**",
    "**/dist/**",
    "**/.react-router/**",
    "**/.wrangler/**",
    "**/.turbo/**",
    "**/.expo/**",
    "**/coverage/**",
    "**/.e2e/**",
    "**/playwright-report/**",
    "**/test-results/**",
  ],
};

/** TypeScript everywhere, no type-aware rules (tsc already runs in `typecheck`). */
export const base = [
  ignores,
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      eqeqeq: ["error", "smart"],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  // Formatting is Prettier's job; this turns off every rule that would fight it.
  prettier,
];

/** React components (web, mobile, api-client hooks). */
export const react = [
  reactHooks.configs.flat.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
  },
];

/** Node-run code: CLI scripts, config files. */
export const node = [
  {
    languageOptions: { globals: { ...globals.node } },
    rules: { "no-console": "off" },
  },
];

export default base;
