// Pieces shared by the sign-in steps and the lock screen.
import type { ReactNode } from "react";
import { View } from "react-native";
import { useColors } from "../lib/prefs";
import { Icon } from "../ui/Icon";
import { T } from "../ui/Text";

export function StepHeader({
  step,
  title,
  children,
}: {
  step?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <View style={{ gap: 8, marginBottom: 24 }}>
      {step ? <T label>{step}</T> : null}
      <T size={40} weight="extrabold" accessibilityRole="header">
        {title}
      </T>
      {typeof children === "string" ? (
        <T size={17} tone="muted">
          {children}
        </T>
      ) : (
        children
      )}
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 12 }}
    >
      <View style={{ marginTop: 2 }}>
        <Icon name="alert" size={20} color={c.over} />
      </View>
      <T weight="medium" tone="over" style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        gap: 8,
        alignItems: "flex-start",
        backgroundColor: c.raised,
        borderRadius: 16,
        padding: 16,
        marginBottom: 20,
      }}
    >
      <View style={{ marginTop: 2 }}>
        <Icon name="alert" size={20} color={c.near} />
      </View>
      <T weight="medium" tone="near" style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

/** Same rule as the web: no repeated or sequential digits. */
export const isWeakPin = (v: string) =>
  /^(\d)\1{5}$/.test(v) || "0123456789".includes(v) || "9876543210".includes(v);

/** "Wrong PIN. 3 tries left…" from an /auth/pin failure. */
export function pinErrorText(
  e: { reason?: string; remaining?: number; message: string } | null,
): string {
  const left = e?.remaining;
  if (left != null) {
    return `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left${
      left <= 2 ? " — after that you’ll need your authenticator" : ""
    }.`;
  }
  if (e?.reason === "cooldown") return e.message;
  return "Couldn’t check your PIN. Try again.";
}
