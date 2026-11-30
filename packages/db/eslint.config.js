import { base, node } from "@kharcha/config/eslint";

export default [...base, { files: ["scripts/**", "drizzle.config.ts"], ...node[0] }];
