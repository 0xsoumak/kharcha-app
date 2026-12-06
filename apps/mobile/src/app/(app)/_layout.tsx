// Signed in: the tabs, plus the add/edit entry screen sliding up over them.
// Keeps the timezone, hide-amounts default and auto-lock in step with /auth/me.
import { useMe } from "@kharcha/api-client/react";
import { Stack } from "expo-router";
import { useEffect } from "react";
import { setTimeZone } from "../../lib/api";
import { useColors, usePrefs } from "../../lib/prefs";
import { setAutoLockSeconds } from "../../lib/session";

export default function AppLayout() {
  const c = useColors();
  const me = useMe();
  const { applyHideAmountsDefault } = usePrefs();
  const settings = me.data?.settings;

  useEffect(() => {
    if (!settings) return;
    setTimeZone(settings.timezone);
    setAutoLockSeconds(settings.autoLockSeconds);
    applyHideAmountsDefault(settings.hideAmountsDefault);
  }, [settings, applyHideAmountsDefault]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="entry" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="filters" options={{ animation: "slide_from_bottom" }} />
    </Stack>
  );
}
