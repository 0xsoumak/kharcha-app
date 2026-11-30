// Domain types. Entities are inferred from their Zod schemas, so the API's
// validation and the TypeScript types can never disagree.
import type { z } from "zod";
import type { budgetSchema } from "./schemas/budgets";
import type { categorySchema } from "./schemas/categories";
import type { settingsSchema } from "./schemas/settings";
import type { transactionSchema } from "./schemas/transactions";

export type {
  CategoryKind,
  CategoryNature,
  DevicePlatform,
  PaymentMethod,
  TxType,
} from "./constants";

/** Calendar date in the user's timezone, `YYYY-MM-DD`. */
export type LocalDate = string;

export type Category = z.infer<typeof categorySchema>;
export type Transaction = z.infer<typeof transactionSchema>;
export type Budget = z.infer<typeof budgetSchema>;
export type Settings = z.infer<typeof settingsSchema>;

/** The editable fields of a transaction, as the client holds them before saving. */
export type NewTransaction = Pick<
  Transaction,
  "type" | "amountPaise" | "categoryId" | "paymentMethod" | "note" | "occurredOn"
>;
