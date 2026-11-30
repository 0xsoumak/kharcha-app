export { generateDevData, devId, type DevData, type DevDataOptions } from "./dev-data";
export { buildDevSeedSql, sqlValue, type DevSeedSqlInput } from "./sql";

/** The dev user's default email (any `*.local` address can't receive real mail). */
export const DEV_EMAIL = "dev@kharcha.local";
