import { formatPaise, type FormatMoneyOptions } from "@kharcha/shared";
import type { TextProps } from "react-native";
import { usePrefs } from "../lib/prefs";
import { T, type Tone } from "./Text";
import type { FontWeight } from "../lib/theme";

interface Props extends FormatMoneyOptions, Omit<TextProps, "children"> {
  paise: number;
  size?: number;
  weight?: FontWeight;
  tone?: Tone;
}

/** Money, formatted for India. Respects hide-amounts (TalkBack hears "Amount hidden"). */
export function Amount({ paise, signed, round, ...rest }: Props) {
  const { hideAmounts } = usePrefs();
  if (hideAmounts) {
    return (
      <T tabular accessibilityLabel="Amount hidden" {...rest}>
        ₹ ••••
      </T>
    );
  }
  return (
    <T tabular {...rest}>
      {formatPaise(paise, { signed, round })}
    </T>
  );
}

/** For accessibility labels and sentences: the amount, or "hidden". */
export function useMoneyText() {
  const { hideAmounts } = usePrefs();
  return (paise: number, opts?: FormatMoneyOptions) =>
    hideAmounts ? "hidden amount" : formatPaise(paise, opts);
}
