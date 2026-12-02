import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { View } from "react-native";
import { useColors } from "../lib/prefs";
import { Icon } from "./Icon";
import { T } from "./Text";

export const useOnline = () =>
  useSyncExternalStore(
    (fn) => onlineManager.subscribe(fn),
    () => onlineManager.isOnline(),
  );

/** Kharcha is online-only: say so plainly when there's no connection. */
export function OfflineBanner() {
  const c = useColors();
  const online = useOnline();
  if (online) return null;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        backgroundColor: c.raised,
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
    >
      <Icon name="wifiOff" size={18} color={c.near} />
      <T size={14} weight="semibold" tone="near" style={{ flex: 1 }}>
        You’re offline. Showing what was loaded; saving needs a connection.
      </T>
    </View>
  );
}
