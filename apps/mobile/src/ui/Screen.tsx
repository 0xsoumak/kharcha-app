import { useMe } from "@kharcha/api-client/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePrefs } from "../lib/prefs";
import { IconButton } from "./Button";
import { OfflineBanner } from "./OfflineBanner";
import { T } from "./Text";

/** The app mark (the icon's "K." on a raised tile) beside the "kharcha." wordmark. */
export function Brand({ size = 28 }: { size?: number }) {
  const { colors: c } = usePrefs();
  const tile = Math.round(size * 1.4);
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
      accessible
      accessibilityRole="header"
      accessibilityLabel="Kharcha"
    >
      <View
        style={{
          width: tile,
          height: tile,
          borderRadius: tile * 0.28,
          backgroundColor: c.raised,
          borderWidth: 1,
          borderColor: c.line,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <T size={size * 0.9} weight="extrabold">
          K
          <T size={size * 0.9} weight="extrabold" tone="accent">
            .
          </T>
        </T>
      </View>
      <T size={size} weight="extrabold">
        kharcha
        <T size={size} weight="extrabold" tone="accent">
          .
        </T>
      </T>
    </View>
  );
}

export function DevBadge() {
  const me = useMe();
  const { colors: c } = usePrefs();
  if (!me.data?.isDev) return null;
  return (
    <View
      accessible
      accessibilityLabel="Dev user, dummy data"
      style={{
        borderWidth: 2,
        borderColor: c.near,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      <T mono weight="bold" size={12} tone="near" style={{ letterSpacing: 1.5 }}>
        DEV
      </T>
    </View>
  );
}

/** Brand bar (DEV badge, hide-amounts toggle) + offline banner, on every tab. */
export function TopBar() {
  const insets = useSafeAreaInsets();
  const { colors: c, hideAmounts, toggleHideAmounts } = usePrefs();
  return (
    <>
      <View
        style={{
          paddingTop: insets.top + 4,
          paddingHorizontal: 16,
          paddingBottom: 4,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderBottomWidth: 2,
          borderColor: c.line,
          backgroundColor: c.bg,
        }}
      >
        <Brand />
        <DevBadge />
        <View style={{ flex: 1 }} />
        <IconButton
          icon={hideAmounts ? "eyeOff" : "eye"}
          label="Hide amounts"
          selected={hideAmounts}
          onPress={toggleHideAmounts}
          filled={false}
          tone={c.muted}
        />
      </View>
      <OfflineBanner />
    </>
  );
}

/** Pull-to-refresh that refetches everything on screen (no polling anywhere). */
export function useRefresh() {
  const qc = useQueryClient();
  const { colors: c } = usePrefs();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <RefreshControl
      refreshing={refreshing}
      colors={[c.onAccent]}
      progressBackgroundColor={c.accent}
      onRefresh={async () => {
        setRefreshing(true);
        await qc.invalidateQueries().catch(() => {});
        setRefreshing(false);
      }}
    />
  );
}

/** Bottom padding that clears the tab bar. */
export const useTabBarSpace = () => useSafeAreaInsets().bottom + 120;

/** A tab screen: top bar, then scrolling content with pull-to-refresh. */
export function Screen({ children, title }: { children: ReactNode; title?: string }) {
  const { colors: c } = usePrefs();
  const refresh = useRefresh();
  const bottom = useTabBarSpace();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: bottom, gap: 20 }}
        refreshControl={refresh}
      >
        {title ? (
          <T size={36} weight="extrabold" accessibilityRole="header">
            {title}
          </T>
        ) : null}
        {children}
      </ScrollView>
    </View>
  );
}
