import { Text as RNText, type TextProps } from "react-native";
import { useColors } from "../lib/prefs";
import { FONTS, type FontWeight } from "../lib/theme";

export type Tone = "ink" | "muted" | "accent" | "near" | "over" | "onAccent";

interface Props extends TextProps {
  size?: number;
  weight?: FontWeight;
  tone?: Tone;
  /** JetBrains Mono: labels, codes, tags. */
  mono?: boolean;
  /** Small uppercase mono label above a value. */
  label?: boolean;
  /** Same-width digits for amounts. */
  tabular?: boolean;
}

/** All text in the app. Bricolage Grotesque by default; sizes in dp. */
export function T({
  size = 16,
  weight = "regular",
  tone = "ink",
  mono,
  label,
  tabular,
  style,
  ...rest
}: Props) {
  const c = useColors();
  if (label) {
    return (
      <RNText
        {...rest}
        style={[
          {
            fontFamily: FONTS.monoBold,
            fontSize: 12,
            letterSpacing: 1.2,
            textTransform: "uppercase",
            color: c[tone === "ink" ? "muted" : tone],
          },
          style,
        ]}
      />
    );
  }
  return (
    <RNText
      {...rest}
      style={[
        {
          fontFamily: mono
            ? weight === "bold" || weight === "extrabold"
              ? FONTS.monoBold
              : FONTS.mono
            : FONTS[weight],
          fontSize: size,
          lineHeight: Math.round(size * (size >= 28 ? 1.1 : 1.35)),
          letterSpacing: size >= 28 ? -0.6 : 0,
          color: c[tone],
          fontVariant: tabular ? ["tabular-nums"] : undefined,
        },
        style,
      ]}
    />
  );
}
