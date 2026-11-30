import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export const THEMES = [
  { id: "charcoal", name: "Charcoal", swatch: "#1c1c1c" },
  { id: "amoled", name: "AMOLED black", swatch: "#000000" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

export const ACCENTS = [
  { id: "lime", name: "Lime", swatch: "#c8f04a" },
  { id: "tangerine", name: "Tangerine", swatch: "#ff9b54" },
  { id: "sky", name: "Sky", swatch: "#6cc6ff" },
  { id: "bubblegum", name: "Bubblegum", swatch: "#ff8ad0" },
  { id: "lavender", name: "Lavender", swatch: "#b9a2ff" },
  { id: "sun", name: "Sun", swatch: "#ffd84d" },
] as const;
export type AccentId = (typeof ACCENTS)[number]["id"];

export interface Prefs {
  theme: ThemeId;
  accent: AccentId;
  hideAmounts: boolean;
  /** False until this device has a hide-amounts value of its own (then the account default no longer applies). */
  hideAmountsSet: boolean;
  /** How the Add dialog opens: the form, or the "describe it" box. */
  entryMode: EntryMode;
}
export type EntryMode = "manual" | "describe";

const STORAGE_KEY = "kharcha:prefs";
const DEFAULT_PREFS: Prefs = {
  theme: "charcoal",
  accent: "lime",
  hideAmounts: false,
  hideAmountsSet: false,
  entryMode: "manual",
};

/**
 * Runs inline in <head> before first paint so the chosen theme/accent
 * apply without a flash. Keep in sync with STORAGE_KEY and the defaults.
 */
export const PREFS_BOOT_SCRIPT = `try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_KEY,
)})||"{}");var r=document.documentElement;r.dataset.theme=p.theme||"charcoal";r.dataset.accent=p.accent||"lime"}catch(e){}`;

function readPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      theme: THEMES.some((t) => t.id === p.theme) ? (p.theme as ThemeId) : DEFAULT_PREFS.theme,
      accent: ACCENTS.some((a) => a.id === p.accent)
        ? (p.accent as AccentId)
        : DEFAULT_PREFS.accent,
      hideAmounts: typeof p.hideAmounts === "boolean" ? p.hideAmounts : DEFAULT_PREFS.hideAmounts,
      // Prefs saved before this flag existed already hold a real choice.
      hideAmountsSet: p.hideAmountsSet ?? typeof p.hideAmounts === "boolean",
      entryMode: p.entryMode === "describe" ? "describe" : "manual",
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

interface PrefsContextValue extends Prefs {
  setPrefs: (patch: Partial<Prefs>) => void;
  toggleHideAmounts: () => void;
  /** The account’s “hide amounts on new devices”; ignored once this device has its own value. */
  applyHideAmountsDefault: (hide: boolean) => void;
}

const PrefsContext = createContext<PrefsContextValue | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setState] = useState<Prefs>(readPrefs);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    root.dataset.accent = prefs.accent;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Storage can be unavailable (private mode); prefs still work for this session.
    }
  }, [prefs]);

  const setPrefs = useCallback(
    (patch: Partial<Prefs>) =>
      setState((p) => ({
        ...p,
        ...patch,
        hideAmountsSet: p.hideAmountsSet || patch.hideAmounts !== undefined,
      })),
    [],
  );
  const toggleHideAmounts = useCallback(
    () => setState((p) => ({ ...p, hideAmounts: !p.hideAmounts, hideAmountsSet: true })),
    [],
  );
  const applyHideAmountsDefault = useCallback(
    (hide: boolean) =>
      setState((p) => (p.hideAmountsSet ? p : { ...p, hideAmounts: hide, hideAmountsSet: true })),
    [],
  );

  const value = useMemo(
    () => ({ ...prefs, setPrefs, toggleHideAmounts, applyHideAmountsDefault }),
    [prefs, setPrefs, toggleHideAmounts, applyHideAmountsDefault],
  );
  return <PrefsContext value={value}>{children}</PrefsContext>;
}

export function usePrefs(): PrefsContextValue {
  const ctx = use(PrefsContext);
  if (!ctx) throw new Error("usePrefs must be used inside <PrefsProvider>");
  return ctx;
}
