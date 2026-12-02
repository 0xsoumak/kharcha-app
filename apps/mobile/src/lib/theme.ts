// Design tokens for Android: the same colours as packages/config/tailwind/tokens.css
// (theme.test.ts fails if they drift). Dark only. No React Native imports here,
// so the test can load it in Node.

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

/** Charcoal, the default. */
export const BASE_COLORS = {
  bg: "#121212",
  surface: "#1c1c1c",
  raised: "#262626",
  /** Decorative dividers only. */
  line: "#2e2e2e",
  /** Control boundaries, ≥ 3:1. */
  edge: "#767676",
  ink: "#f4f4f1",
  muted: "#a8a8a3",
  onAccent: "#121212",
  near: "#ffb547",
  over: "#ff7a6b",
} as const;

export const AMOLED_COLORS = {
  bg: "#000000",
  surface: "#0e0e0e",
  raised: "#1a1a1a",
  line: "#2a2a2a",
} as const;

export type Colors = { [K in keyof typeof BASE_COLORS]: string } & { accent: string };

export function colorsFor(theme: ThemeId, accent: AccentId): Colors {
  return {
    ...BASE_COLORS,
    ...(theme === "amoled" ? AMOLED_COLORS : {}),
    accent: ACCENTS.find((a) => a.id === accent)?.swatch ?? ACCENTS[0].swatch,
  };
}

/** Android can't pick a weight from one family, so each weight is its own font. */
export const FONTS = {
  regular: "BricolageGrotesque_400Regular",
  medium: "BricolageGrotesque_500Medium",
  semibold: "BricolageGrotesque_600SemiBold",
  bold: "BricolageGrotesque_700Bold",
  extrabold: "BricolageGrotesque_800ExtraBold",
  mono: "JetBrainsMono_500Medium",
  monoBold: "JetBrainsMono_700Bold",
} as const;
export type FontWeight = Exclude<keyof typeof FONTS, "mono" | "monoBold">;

/** Translucent version of a #rrggbb colour. */
export function alpha(hex: string, a: number): string {
  const n = Math.round(Math.max(0, Math.min(1, a)) * 255);
  return `${hex}${n.toString(16).padStart(2, "0")}`;
}
