import { base, node, react } from "@kharcha/config/eslint";

export default [
  ...base,
  ...react,
  // Metro only reads CommonJS config.
  {
    files: ["metro.config.js"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  ...node.map((c) => ({ ...c, files: ["*.js", "*.mjs", "app.config.ts"] })),
];
