import { base, node, react } from "@kharcha/config/eslint";

export default [
  ...base,
  ...react,
  // Build-time Node scripts (bundle size check).
  ...node.map((c) => ({ ...c, files: ["scripts/**"] })),
];
