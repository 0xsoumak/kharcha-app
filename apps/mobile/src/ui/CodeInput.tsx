import { useEffect, type Ref } from "react";
import { TextInput, View, type TextInputInstance } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useColors } from "../lib/prefs";
import { FONTS } from "../lib/theme";
import { T } from "./Text";

/**
 * Six digit boxes over one real (invisible) input, so the number pad,
 * paste and TalkBack all work on a single field. Calls `onComplete` at 6 digits.
 */
export function CodeInput({
  ref,
  label,
  value,
  onChange,
  onComplete,
  mask,
  invalid,
  shakeKey = 0,
  disabled,
  autoFocus,
}: {
  ref?: Ref<TextInputInstance>;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  mask?: boolean;
  invalid?: boolean;
  /** Bump to shake (wrong code). */
  shakeKey?: number;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const c = useColors();
  const x = useSharedValue(0);
  useEffect(() => {
    if (!shakeKey) return;
    const t = { duration: 60, reduceMotion: ReduceMotion.System };
    x.value = withSequence(
      withTiming(-10, t),
      withTiming(10, t),
      withTiming(-6, t),
      withTiming(6, t),
      withTiming(0, t),
    );
  }, [shakeKey, x]);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={{ gap: 10 }}>
      <T label>{label}</T>
      <Animated.View style={[{ flexDirection: "row", gap: 8 }, shake]}>
        {Array.from({ length: 6 }, (_, i) => {
          const ch = value[i];
          const active = i === Math.min(value.length, 5);
          return (
            <View
              key={i}
              importantForAccessibility="no-hide-descendants"
              style={{
                flex: 1,
                height: 64,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: invalid ? c.over : active && !disabled ? c.accent : c.edge,
                backgroundColor: c.bg,
                alignItems: "center",
                justifyContent: "center",
                opacity: disabled ? 0.5 : 1,
              }}
            >
              <T size={28} weight="extrabold" tabular>
                {ch ? (mask ? "•" : ch) : ""}
              </T>
            </View>
          );
        })}
        <TextInput
          ref={ref}
          value={value}
          onChangeText={(t) => {
            const v = t.replace(/\D/g, "").slice(0, 6);
            onChange(v);
            if (v.length === 6) onComplete?.(v);
          }}
          editable={!disabled}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          maxLength={6}
          secureTextEntry={mask}
          autoComplete={mask ? "off" : "one-time-code"}
          importantForAutofill={mask ? "no" : "auto"}
          accessibilityLabel={label}
          accessibilityValue={{
            text: mask ? `${value.length} of 6 digits entered` : value || "empty",
          }}
          caretHidden
          contextMenuHidden={mask}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            opacity: 0.011,
            color: "transparent",
            fontFamily: FONTS.regular,
          }}
        />
      </Animated.View>
    </View>
  );
}
