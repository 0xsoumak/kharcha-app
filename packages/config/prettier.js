import { fileURLToPath } from "node:url";

/** @type {import("prettier").Config} */
export default {
  printWidth: 100,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  // Resolved from here so workspaces don't each need the plugin installed.
  plugins: [fileURLToPath(import.meta.resolve("prettier-plugin-tailwindcss"))],
  // Tailwind v4 reads classes from the CSS entry point, not a JS config.
  tailwindStylesheet: "./apps/web/app/app.css",
  tailwindFunctions: ["clsx", "cn"],
};
