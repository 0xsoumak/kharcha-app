import type { LimitStatus } from "@kharcha/shared";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useColors } from "../lib/prefs";
import { T } from "./Text";

/** Shared track length for a list of budget bars: the worst overspend, capped at 2× the limit. */
export function meterScale(ratios: (number | null)[]): number {
  return Math.min(2, Math.max(1, ...ratios.map((r) => r ?? 0)));
}

/**
 * Budget bar (same rules as the web Meter). Status is never colour alone —
 * callers add text. Past `scale` > 1 the limit is a hollow notch inside the
 * track; the pace marker is a solid pill.
 */
export function Meter({
  ratio,
  status,
  marker,
  size = "sm",
  label,
  animate = false,
  scale = 1,
}: {
  ratio: number;
  status: LimitStatus;
  marker?: number;
  size?: "sm" | "lg";
  label: string;
  animate?: boolean;
  scale?: number;
}) {
  const c = useColors();
  const span = Math.max(1, scale);
  const pct = (Math.max(0, Math.min(span, ratio)) / span) * 100;
  const limitAt = span > 1 ? 100 / span : null;
  const h = size === "lg" ? 16 : 10;
  const fill = { none: c.ink, ok: c.accent, near: c.near, over: c.over }[status];

  const width = useSharedValue(animate ? 0 : pct);
  useEffect(() => {
    width.value = animate
      ? withTiming(pct, {
          duration: 900,
          easing: Easing.out(Easing.quad),
          reduceMotion: ReduceMotion.System,
        })
      : pct;
  }, [pct, animate, width]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${width.value}%` }));

  const mark = (left: number, hollow: boolean) => (
    <View
      style={{
        position: "absolute",
        top: -6,
        bottom: -6,
        left: `${left}%`,
        width: hollow ? 10 : 4,
        marginLeft: hollow ? -5 : -2,
        borderRadius: 99,
        backgroundColor: hollow ? c.surface : c.ink,
        borderWidth: hollow ? 2 : 0,
        borderColor: c.ink,
      }}
    />
  );

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ text: `${Math.round(ratio * 100)}% used` }}
      style={{ height: h, width: "100%" }}
    >
      <View style={{ ...absFill, borderRadius: 99, backgroundColor: c.raised, overflow: "hidden" }}>
        <Animated.View
          style={[{ height: "100%", borderRadius: 99, backgroundColor: fill }, fillStyle]}
        />
      </View>
      {limitAt != null && mark(limitAt, true)}
      {marker != null && mark((Math.max(0, Math.min(1, marker)) / span) * 100, false)}
    </View>
  );
}

const absFill = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

/** One-line key for the budget notch, shown above lists that have one. */
export function BudgetLineKey() {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
      <View
        style={{ width: 10, height: 16, borderRadius: 99, borderWidth: 2, borderColor: c.ink }}
      />
      <T size={14} tone="muted">
        Budget. Bars past it are over.
      </T>
    </View>
  );
}
