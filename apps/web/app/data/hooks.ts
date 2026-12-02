// Data hooks for the screens: the shared TanStack Query hooks from
// @kharcha/api-client, plus the few that only the web app needs.
import { useCategories } from "@kharcha/api-client/react";
import { parseEntryText, type ParsedEntry } from "@kharcha/shared";
import { ApiClientError } from "@kharcha/api-client";
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { useToast } from "../components/Toast";
import { api, errorMessage, today } from "../lib/api";

export {
  queryKeys,
  useAllCategories,
  useApi,
  useBackupCodesLeft,
  useBudgets,
  useCategories,
  useCreateCategory,
  useCreateTransaction,
  useCycleHistory,
  useDeleteCategory,
  useDeleteTransaction,
  useDevices,
  useLogout,
  useMe,
  useRecentTransactions,
  useReorderCategories,
  useRestoreTransaction,
  useRevokeDevice,
  useSetBudget,
  useSettings,
  useSummary,
  useTransactionList,
  useUpdateCategory,
  useUpdateSettings,
  useUpdateTransaction,
  useWeekdayRhythm,
  type TransactionListFilters,
} from "@kharcha/api-client/react";

/**
 * "Describe it": free text → a draft for the review form. The API reads it
 * with Workers AI (rules as its fallback); if the API can't be reached, the
 * same rule-based parser runs here so the form still fills.
 */
export function useParseEntry() {
  const categories = useCategories();
  return useMutation({
    mutationFn: async (text: string): Promise<ParsedEntry> => {
      if (!text.trim()) throw new Error("Type what you spent or received.");
      try {
        return await api.entries.parse(text);
      } catch (e) {
        // A real answer from the API (bad input, session ended) is shown as is.
        if (e instanceof ApiClientError && e.status < 500) throw e;
        const list = categories.data ?? [];
        return { ...parseEntryText(text, { categories: list, today: today() }), source: "rules" };
      }
    },
  });
}

/**
 * For fire-and-forget mutations (`mutate`, not `mutateAsync`): shows a toast
 * if saving fails. Optimistic hooks have already rolled back by then.
 */
export function useFailToast(fallback = "Couldn’t save. Check your connection and try again.") {
  const toast = useToast();
  return useCallback(
    (err: unknown) => toast({ message: errorMessage(err, fallback) }),
    [toast, fallback],
  );
}
