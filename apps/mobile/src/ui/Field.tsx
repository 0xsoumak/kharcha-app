import type { Ref } from "react";
import { TextInput, View, type TextInputInstance, type TextInputProps } from "react-native";
import { useColors } from "../lib/prefs";
import { FONTS } from "../lib/theme";
import { FieldError } from "./Chip";
import { T } from "./Text";

interface Props extends TextInputProps {
  label: string;
  hideLabel?: boolean;
  error?: string | null;
  hint?: string;
  big?: boolean;
}

/** Labelled text input with an error line. */
export function Field({
  ref,
  label,
  hideLabel,
  error,
  hint,
  big,
  style,
  ...rest
}: Props & { ref?: Ref<TextInputInstance> }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      {!hideLabel && <T label>{label}</T>}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={c.muted}
        selectionColor={c.accent}
        cursorColor={c.accent}
        style={[
          {
            minHeight: big ? 64 : 52,
            borderRadius: 16,
            borderWidth: 2,
            borderColor: error ? c.over : c.edge,
            backgroundColor: c.bg,
            paddingHorizontal: 16,
            color: c.ink,
            fontFamily: FONTS.semibold,
            fontSize: big ? 20 : 17,
          },
          style,
        ]}
        {...rest}
      />
      {hint && !error ? (
        <T size={14} tone="muted">
          {hint}
        </T>
      ) : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </View>
  );
}
