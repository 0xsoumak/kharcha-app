// Per-device preferences: theme, accent and hide-amounts. Same rules as the
// web's lib/prefs.tsx: a new device starts from the account's "hide amounts on
// new devices" until it has a value of its own.
import * as SecureStore from "expo-secure-store";
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { ACCENTS, THEMES, colorsFor, type AccentId, type Colors, type ThemeId } from "./theme";

export interface Prefs {
  theme: ThemeId;
  accent: AccentId;
  hideAmounts: boolean;
  /** False until this device has a hide-amounts value of its own. */
  hideAmountsSet: boolean;
  /** Which tab "New entry" opens on: the last one used. */
  entryMode: EntryMode;
}

export type EntryMode = "manual" | "ai";

const KEY = "kh_prefs";
const DEFAULTS: Prefs = {
  theme: "charcoal",
  accent: "lime",
  hideAmounts: false,
  hideAmountsSet: false,
  entryMode: "manual",
};

/** Read once at launch, before the first screen, so there's no flash of the default theme. */
export async function loadPrefs(): Promise<Prefs> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      theme: THEMES.some((t) => t.id === p.theme) ? (p.theme as ThemeId) : DEFAULTS.theme,
      accent: ACCENTS.some((a) => a.id === p.accent) ? (p.accent as AccentId) : DEFAULTS.accent,
      hideAmounts: p.hideAmounts === true,
      hideAmountsSet: p.hideAmountsSet === true,
      entryMode: p.entryMode === "ai" ? "ai" : "manual",
    };
  } catch {
    return DEFAULTS;
  }
}

interface PrefsValue extends Prefs {
  colors: Colors;
  setPrefs: (patch: Partial<Prefs>) => void;
  toggleHideAmounts: () => void;
  /** The account's "hide amounts on new devices"; ignored once this device has its own value. */
  applyHideAmountsDefault: (hide: boolean) => void;
}

const PrefsContext = createContext<PrefsValue | null>(null);

export function PrefsProvider({ initial, children }: { initial: Prefs; children: ReactNode }) {
  const [prefs, setState] = useState(initial);

  const setPrefs = useCallback((patch: Partial<Prefs>) => {
    setState((p) => {
      const next = { ...p, ...patch };
      void SecureStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const toggleHideAmounts = useCallback(
    () =>
      setState((p) => {
        const next = { ...p, hideAmounts: !p.hideAmounts, hideAmountsSet: true };
        void SecureStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {});
        return next;
      }),
    [],
  );

  const applyHideAmountsDefault = useCallback(
    (hide: boolean) => setState((p) => (p.hideAmountsSet ? p : { ...p, hideAmounts: hide })),
    [],
  );

  const value = useMemo(
    () => ({
      ...prefs,
      colors: colorsFor(prefs.theme, prefs.accent),
      setPrefs,
      toggleHideAmounts,
      applyHideAmountsDefault,
    }),
    [prefs, setPrefs, toggleHideAmounts, applyHideAmountsDefault],
  );
  return <PrefsContext value={value}>{children}</PrefsContext>;
}

export function usePrefs(): PrefsValue {
  const v = use(PrefsContext);
  if (!v) throw new Error("usePrefs needs <PrefsProvider>");
  return v;
}

export const useColors = () => usePrefs().colors;
