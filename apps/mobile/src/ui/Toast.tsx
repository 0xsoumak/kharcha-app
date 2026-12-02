import { createContext, use, useCallback, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "../lib/prefs";
import { T } from "./Text";

interface ToastInput {
  message: string;
  action?: { label: string; onAction: () => void };
}
type Show = (t: ToastInput) => void;

const ToastContext = createContext<Show | null>(null);

/** One toast at a time, above the tab bar. With an action (Undo) it stays a little longer. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<Show>((t) => {
    if (timer.current) clearTimeout(timer.current);
    const id = Date.now();
    setToast({ ...t, id });
    AccessibilityInfo.announceForAccessibility(t.message);
    timer.current = setTimeout(
      () => setToast((cur) => (cur?.id === id ? null : cur)),
      t.action ? 6000 : 3500,
    );
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      {toast && (
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 100 }}
        >
          <Animated.View
            key={toast.id}
            entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)}
            exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)}
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              backgroundColor: c.ink,
              borderRadius: 18,
              paddingLeft: 18,
              paddingRight: toast.action ? 6 : 18,
              minHeight: 56,
              elevation: 8,
            }}
          >
            <T weight="semibold" style={{ flex: 1, color: c.bg, paddingVertical: 12 }}>
              {toast.message}
            </T>
            {toast.action && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  toast.action?.onAction();
                  setToast(null);
                }}
                style={({ pressed }) => ({
                  minHeight: 44,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  justifyContent: "center",
                  backgroundColor: pressed ? "rgba(0,0,0,0.12)" : "transparent",
                })}
              >
                <T weight="extrabold" style={{ color: c.bg }}>
                  {toast.action.label}
                </T>
              </Pressable>
            )}
          </Animated.View>
        </View>
      )}
    </ToastContext>
  );
}

export function useToast(): Show {
  const show = use(ToastContext);
  if (!show) throw new Error("useToast needs <ToastProvider>");
  return show;
}
