// Drizzle schema, typed D1 client and id helper.
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export * from "./schema";
export { newId } from "./id";
export { schema };

/** Typed Drizzle client over a D1 binding (`env.DB` in the Worker). */
export function createDb(d1: Parameters<typeof drizzle>[0]) {
  return drizzle(d1, { schema });
}
export type Db = ReturnType<typeof createDb>;
