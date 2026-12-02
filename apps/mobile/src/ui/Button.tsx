import {
  ActivityIndicator,
  Pressable,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useColors } from "../lib/prefs";
import { Icon, type IconName } from "./Icon";
import { T } from "./Text";

type Variant = "primary" | "secondary" | "ghost" | "danger";

interface Props extends Omit<PressableProps, "children" | "style"> {
  title: string;
  variant?: Variant;
  icon?: IconName;
  /** Icon after the title instead of before. */
  iconEnd?: boolean;
  busy?: boolean;
  /** Text shown while busy, e.g. "Saving…". */
  busyTitle?: string;
  size?: "md" | "lg";
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  variant = "primary",
  icon,
  iconEnd,
  busy,
  busyTitle,
  size = "md",
  disabled,
  style,
  ...rest
}: Props) {
  const c = useColors();
  const fg =
    variant === "primary"
      ? c.onAccent
      : variant === "danger"
        ? c.over
        : variant === "ghost"
          ? c.accent
          : c.ink;
  const bg = variant === "primary" ? c.accent : variant === "ghost" ? "transparent" : c.raised;
  const off = disabled || busy;
  const iconEl = icon ? <Icon name={icon} size={20} color={fg} strokeWidth={2.6} /> : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      android_ripple={{ color: "rgba(255,255,255,0.12)", borderless: false }}
      style={({ pressed }) => [
        {
          minHeight: size === "lg" ? 56 : 48,
          paddingHorizontal: variant === "ghost" ? 8 : 20,
          borderRadius: 16,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 8,
          opacity: off ? 0.6 : pressed ? 0.85 : 1,
          overflow: "hidden",
        },
        style,
      ]}
      {...rest}
    >
      {busy ? <ActivityIndicator color={fg} /> : !iconEnd && iconEl}
      <T size={size === "lg" ? 18 : 16} weight="bold" style={{ color: fg }}>
        {busy && busyTitle ? busyTitle : title}
      </T>
      {!busy && iconEnd && iconEl}
    </Pressable>
  );
}

/** Round icon-only button (header actions, cycle arrows). */
export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  tone,
  filled = true,
  selected,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: string;
  filled?: boolean;
  /** Makes it an on/off switch (e.g. hide amounts). */
  selected?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={selected === undefined ? "button" : "switch"}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, checked: selected }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: filled
          ? pressed
            ? c.raised
            : c.surface
          : pressed
            ? c.surface
            : "transparent",
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <View>
        <Icon name={icon} size={22} color={tone ?? c.ink} />
      </View>
    </Pressable>
  );
}
