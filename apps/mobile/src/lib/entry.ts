// Opening the add/edit screen: the entry being edited is handed over in
// memory (it's already in the list the user tapped), not through the URL.
import type { PaymentMethod, Transaction } from "@kharcha/shared";
import { router } from "expo-router";

let editing: Transaction | null = null;

/** Open empty, or pass an entry to edit it. */
export function openEntry(tx?: Transaction) {
  editing = tx ?? null;
  router.push("/entry");
}

export const editingEntry = () => editing;

/** The last payment method used, so the next new entry starts with it. */
let lastMethod: PaymentMethod = "upi";
export const lastPaymentMethod = () => lastMethod;
export function rememberPaymentMethod(m: PaymentMethod) {
  lastMethod = m;
}
