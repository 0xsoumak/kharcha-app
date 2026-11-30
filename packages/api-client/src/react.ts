// TanStack Query hooks over `createApi`, shared by web and Android. Wrap the
// app in <ApiProvider api={createApi(...)}> (inside a QueryClientProvider).
// No polling anywhere: data refreshes on focus and after mutations.
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import type { Category, LocalDate, TransactionInput, TransactionPatch } from "@kharcha/shared";
import { createContext, createElement, useContext, type ReactNode } from "react";
import type { Api, TransactionQuery } from "./api";

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ api, children }: { api: Api; children?: ReactNode }) {
  return createElement(ApiContext.Provider, { value: api }, children);
}

export function useApi(): Api {
  const api = useContext(ApiContext);
  if (!api) throw new Error("useApi needs an <ApiProvider> above it.");
  return api;
}

type TransactionPage = Awaited<ReturnType<Api["transactions"]["list"]>>;
/** List filters without paging — the infinite query owns the cursor. */
export type TransactionListFilters = Omit<TransactionQuery, "cursor">;

export const queryKeys = {
  me: ["me"] as const,
  settings: ["settings"] as const,
  devices: ["devices"] as const,
  backupCodesLeft: ["backup-codes-left"] as const,
  categories: ["categories", "active"] as const,
  allCategories: ["categories", "all"] as const,
  summary: (cycle: LocalDate) => ["summary", cycle] as const,
  budgets: (cycle: LocalDate) => ["budgets", cycle] as const,
  // Under "summary" so every money change refreshes them too.
  cycleHistory: (cycle: LocalDate, count: number) => ["summary", "history", cycle, count] as const,
  weekdays: (cycle: LocalDate) => ["summary", "weekdays", cycle] as const,
  recent: (limit: number) => ["transactions", "recent", limit] as const,
  list: (f: TransactionListFilters) => ["transactions", "list", f] as const,
};

/** Everything that depends on entries. */
const MONEY = ["summary", "budgets", "transactions"];
/** Everything that shows categories. */
const CATEGORY_DEPENDENTS = ["categories", ...MONEY];

function useInvalidate() {
  const qc = useQueryClient();
  return (...roots: string[]) =>
    Promise.all(roots.map((r) => qc.invalidateQueries({ queryKey: [r] })));
}

/* ---------- session ---------- */

export function useMe() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.me, queryFn: api.auth.me, staleTime: Infinity });
}

export function useLogout() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.auth.logout, onSuccess: () => qc.clear() });
}

export function useDevices() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.devices, queryFn: api.devices.list });
}

export function useRevokeDevice() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: api.devices.revoke, onSuccess: () => invalidate("devices") });
}

export function useBackupCodesLeft() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.backupCodesLeft, queryFn: api.security.backupCodesLeft });
}

/* ---------- settings ---------- */

export function useSettings() {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.settings, queryFn: api.settings.get });
}

export function useUpdateSettings() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.settings.update,
    // Cycle boundaries change everything downstream.
    onSuccess: () => qc.invalidateQueries(),
  });
}

/* ---------- categories ---------- */

export function useCategories() {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => api.categories.list(),
    staleTime: 5 * 60_000,
  });
}

export function useAllCategories() {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.allCategories,
    queryFn: () => api.categories.list({ archived: true }),
  });
}

export function useCreateCategory() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.categories.create,
    onSuccess: () => invalidate(...CATEGORY_DEPENDENTS),
  });
}

export function useUpdateCategory() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Parameters<Api["categories"]["update"]>[1];
    }) => api.categories.update(id, patch),
    // Optimistic for the quick toggles (fixed/flexible, archive) so rows move at once.
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: queryKeys.allCategories });
      const previous = qc.getQueryData<Category[]>(queryKeys.allCategories);
      if (previous && (patch.nature || patch.archived !== undefined)) {
        qc.setQueryData<Category[]>(
          queryKeys.allCategories,
          previous.map((c) =>
            c.id !== id
              ? c
              : {
                  ...c,
                  nature: patch.nature ?? c.nature,
                  archivedAt:
                    patch.archived === undefined
                      ? c.archivedAt
                      : patch.archived
                        ? (c.archivedAt ?? new Date().toISOString())
                        : null,
                },
          ),
        );
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.allCategories, ctx.previous);
    },
    onSettled: () => invalidate(...CATEGORY_DEPENDENTS),
  });
}

/** Optimistic: the dropped order shows immediately; rolls back if saving fails. */
export function useReorderCategories() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.categories.reorder,
    onMutate: async (ids: string[]) => {
      await qc.cancelQueries({ queryKey: queryKeys.allCategories });
      const previous = qc.getQueryData<Category[]>(queryKeys.allCategories);
      if (previous) {
        const slots = ids
          .map((id) => previous.find((c) => c.id === id)?.sort ?? 0)
          .sort((a, b) => a - b);
        const sortOf = new Map(ids.map((id, i) => [id, slots[i]!]));
        qc.setQueryData<Category[]>(
          queryKeys.allCategories,
          previous
            .map((c) => (sortOf.has(c.id) ? { ...c, sort: sortOf.get(c.id)! } : c))
            .sort((a, b) => a.sort - b.sort),
        );
      }
      return { previous };
    },
    onError: (_e, _ids, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.allCategories, ctx.previous);
    },
    onSettled: () => invalidate("categories", "budgets"),
  });
}

export function useDeleteCategory() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.categories.remove,
    onSuccess: () => invalidate(...CATEGORY_DEPENDENTS),
  });
}

/* ---------- summary + budgets ---------- */

export function useSummary(cycle: LocalDate) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.summary(cycle),
    queryFn: () => api.summary(cycle),
    // Keep the previous cycle on screen while the next one loads — no flashing.
    placeholderData: keepPreviousData,
  });
}

export function useCycleHistory(cycle: LocalDate, count = 6) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.cycleHistory(cycle, count),
    queryFn: () => api.insights.cycles(cycle, count),
    placeholderData: keepPreviousData,
  });
}

export function useWeekdayRhythm(cycle: LocalDate) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.weekdays(cycle),
    queryFn: () => api.insights.weekdays(cycle),
    placeholderData: keepPreviousData,
  });
}

export function useBudgets(cycle: LocalDate) {
  const api = useApi();
  return useQuery({ queryKey: queryKeys.budgets(cycle), queryFn: () => api.budgets.get(cycle) });
}

export function useSetBudget() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.budgets.set,
    onSuccess: () => invalidate("budgets", "summary"),
  });
}

/* ---------- transactions ---------- */

export function useRecentTransactions(limit = 5) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.recent(limit),
    queryFn: async () => (await api.transactions.list({ limit })).items,
  });
}

export function useTransactionList(filters: TransactionListFilters) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: queryKeys.list(filters),
    queryFn: ({ pageParam }) => api.transactions.list({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useCreateTransaction() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: TransactionInput) => api.transactions.create(input),
    onSuccess: () => invalidate(...MONEY),
  });
}

export function useUpdateTransaction() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: TransactionPatch }) =>
      api.transactions.update(id, patch),
    onSuccess: () => invalidate(...MONEY),
  });
}

/** Optimistic: the row disappears from lists immediately; Undo (restore) brings it back. */
export function useDeleteTransaction() {
  const api = useApi();
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.transactions.remove,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ["transactions"] });
      qc.setQueriesData<InfiniteData<TransactionPage>>(
        { queryKey: ["transactions", "list"] },
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((p) => ({ ...p, items: p.items.filter((t) => t.id !== id) })),
          },
      );
    },
    onSettled: () => invalidate(...MONEY),
  });
}

export function useRestoreTransaction() {
  const api = useApi();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.transactions.restore,
    onSettled: () => invalidate(...MONEY),
  });
}
