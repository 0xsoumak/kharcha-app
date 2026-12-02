// One function per endpoint: plain inputs in, typed bodies out, errors
// thrown as `ApiClientError`. The hooks in ./react.ts are thin wrappers.
import type {
  AuthBackupCodeInput,
  AuthPinInput,
  AuthTotpInput,
  BudgetSetInput,
  CategoryCreateInput,
  CategoryPatchInput,
  LocalDate,
  PinResetInput,
  SettingsPatch,
  TransactionInput,
  TransactionPatch,
} from "@kharcha/shared";
import { createClient, unwrap, unwrapText, type Client, type ClientOptions } from "./client";

/** GET /transactions filters, as the screens hold them (all optional except the range). */
export interface TransactionQuery {
  /** Cycle start date, "all", or "custom" (then `from`/`to` apply, both inclusive). */
  cycle?: LocalDate | "all" | "custom";
  from?: LocalDate;
  to?: LocalDate;
  type?: TransactionInput["type"];
  categoryId?: string;
  method?: TransactionInput["paymentMethod"];
  minPaise?: number;
  q?: string;
  cursor?: string;
  limit?: number;
}

/** Query strings carry strings: drop empty values, stringify the rest. */
function toQuery<T extends object>(q: T): { [K in keyof T]?: string } {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== null && v !== "") out[k] = String(v);
  }
  return out;
}

export function createApi(clientOrOptions: Client | ClientOptions = {}) {
  const c = "api" in clientOrOptions ? clientOrOptions : createClient(clientOrOptions);
  const api = c.api;

  return {
    client: c,
    health: () => unwrap(api.health.$get()),

    auth: {
      start: (email: string) => unwrap(api.auth.start.$post({ json: { email } })),
      totp: (json: AuthTotpInput) => unwrap(api.auth.totp.$post({ json })),
      backupCode: (json: AuthBackupCodeInput) => unwrap(api.auth["backup-code"].$post({ json })),
      pin: (json: AuthPinInput) => unwrap(api.auth.pin.$post({ json })),
      resetPin: (json: PinResetInput) => unwrap(api.auth.pin.reset.$post({ json })),
      logout: () => unwrap(api.auth.logout.$post()),
      me: () => unwrap(api.auth.me.$get()),
    },

    devices: {
      list: () => unwrap(api.devices.$get()),
      revoke: (id: string) => unwrap(api.devices[":id"].$delete({ param: { id } })),
    },

    security: {
      changePin: (currentPin: string, newPin: string) =>
        unwrap(api.security.pin.$post({ json: { currentPin, newPin } })),
      backupCodesLeft: () => unwrap(api.security["backup-codes"].$get()),
      regenerateBackupCodes: (pin: string) =>
        unwrap(api.security["backup-codes"].$post({ json: { pin } })),
      relinkStart: () => unwrap(api.security.totp.relink.$post()),
      relinkConfirm: (pending: string, code: string) =>
        unwrap(api.security.totp.relink.confirm.$post({ json: { pending, code } })),
    },

    transactions: {
      list: (query: TransactionQuery = {}) =>
        unwrap(api.transactions.$get({ query: toQuery(query) })),
      create: (json: TransactionInput) => unwrap(api.transactions.$post({ json })),
      update: (id: string, json: TransactionPatch) =>
        unwrap(api.transactions[":id"].$patch({ param: { id }, json })),
      remove: (id: string) => unwrap(api.transactions[":id"].$delete({ param: { id } })),
      restore: (id: string) => unwrap(api.transactions[":id"].restore.$post({ param: { id } })),
    },

    entries: {
      /** "Describe it": free text → a draft for the review form (AI, rules as fallback). */
      parse: (text: string) => unwrap(api.entries.parse.$post({ json: { text } })),
    },

    categories: {
      /** Active only, unless `archived` is true. */
      list: (opts: { archived?: boolean } = {}) =>
        unwrap(
          api.categories.$get({
            query: toQuery({ archived: opts.archived ? "include" : undefined }),
          }),
        ),
      create: (json: CategoryCreateInput) => unwrap(api.categories.$post({ json })),
      update: (id: string, json: CategoryPatchInput) =>
        unwrap(api.categories[":id"].$patch({ param: { id }, json })),
      reorder: (ids: string[]) => unwrap(api.categories.order.$put({ json: { ids } })),
      remove: (id: string) => unwrap(api.categories[":id"].$delete({ param: { id } })),
    },

    budgets: {
      get: (cycle: LocalDate) => unwrap(api.budgets.$get({ query: { cycle } })),
      set: (json: BudgetSetInput) => unwrap(api.budgets.$put({ json })),
    },

    summary: (cycle: LocalDate) => unwrap(api.summary.$get({ query: { cycle } })),

    insights: {
      /** `count` cycles ending at `cycle`, oldest first. */
      cycles: (cycle: LocalDate, count?: number) =>
        unwrap(api.insights.cycles.$get({ query: { cycle, ...toQuery({ count }) } })),
      weekdays: (cycle: LocalDate) => unwrap(api.insights.weekdays.$get({ query: { cycle } })),
    },

    settings: {
      get: () => unwrap(api.settings.$get()),
      update: (json: SettingsPatch) => unwrap(api.settings.$patch({ json })),
    },

    exportCsv: () => unwrapText(api["export.csv"].$get()),
  };
}
export type Api = ReturnType<typeof createApi>;
