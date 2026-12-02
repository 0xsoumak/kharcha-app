import { Pressable, View, type AccessibilityRole } from "react-native";
import { useColors } from "../lib/prefs";
import { T } from "./Text";

/** A selectable pill (radio-style inside a ChipRow). */
export function Chip({
  label,
  emoji,
  selected,
  onPress,
  role = "radio",
  accessibilityLabel,
}: {
  label: string;
  emoji?: string;
  selected: boolean;
  onPress: () => void;
  role?: AccessibilityRole;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === "radio" ? { checked: selected } : { selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: 16,
        borderWidth: 2,
        borderColor: selected ? c.accent : c.edge,
        backgroundColor: selected ? c.accent : pressed ? c.raised : "transparent",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      })}
    >
      {emoji ? <T size={16}>{emoji}</T> : null}
      <T weight="semibold" tone={selected ? "onAccent" : "ink"}>
        {label}
      </T>
    </Pressable>
  );
}

/** Wrapping row of chips with a label above. */
export function ChipRow({
  label,
  children,
  error,
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 8 }}>
      <T label>{label}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>
      {error ? <FieldError>{error}</FieldError> : null}
    </View>
  );
}

export function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <T accessibilityRole="alert" accessibilityLiveRegion="polite" weight="medium" tone="over">
      {children}
    </T>
  );
}
