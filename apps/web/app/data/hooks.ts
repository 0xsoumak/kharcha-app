// Data hooks for the screens: the shared TanStack Query hooks from
// @kharcha/api-client, plus the few that only the web app needs.
import { useCategories } from "@kharcha/api-client/react";
import { parseEntryText, type EntryDraft } from "@kharcha/shared";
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
 * "Describe it": free text → a draft for the review form. Rule-based and
 * on-device for now; the planned `/entries/parse` (Workers AI) will slot in here.
 */
export function useParseEntry() {
  const categories = useCategories();
  return useMutation({
    mutationFn: async (text: string): Promise<EntryDraft> => {
      if (!text.trim()) throw new Error("Type what you spent or received.");
      const list = categories.data ?? (await api.categories.list());
      return parseEntryText(text, { categories: list, today: today() });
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
