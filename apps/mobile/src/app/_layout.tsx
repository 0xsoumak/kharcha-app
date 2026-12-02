// Root: fonts, saved tokens and prefs load behind the splash screen; then
// either sign-in or the app, with the lock screen over the app when locked.
// Screenshots are blocked and the recents preview is blank everywhere (FLAG_SECURE).
// One file per weight: the package index would bundle every weight and italic.
import { BricolageGrotesque_400Regular } from "@expo-google-fonts/bricolage-grotesque/400Regular";
import { BricolageGrotesque_500Medium } from "@expo-google-fonts/bricolage-grotesque/500Medium";
import { BricolageGrotesque_600SemiBold } from "@expo-google-fonts/bricolage-grotesque/600SemiBold";
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { JetBrainsMono_700Bold } from "@expo-google-fonts/jetbrains-mono/700Bold";
import { ApiProvider } from "@kharcha/api-client/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { usePreventScreenCapture } from "expo-screen-capture";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LockScreen } from "../features/LockScreen";
import { api, queryClient } from "../lib/api";
import { PrefsProvider, loadPrefs, useColors, type Prefs } from "../lib/prefs";
import { bootSession, useSession } from "../lib/session";
import { ToastProvider } from "../ui/Toast";

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  usePreventScreenCapture();
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
  });
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const session = useSession();

  useEffect(() => {
    void Promise.all([bootSession(), loadPrefs().then(setPrefs)]);
  }, []);

  // A font that fails to load falls back to the system font rather than blocking the app.
  const ready = (fontsLoaded || !!fontError) && !!prefs && session.status !== "loading";
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready || !prefs) return null;

  return (
    <SafeAreaProvider>
      <PrefsProvider initial={prefs}>
        <QueryClientProvider client={queryClient}>
          <ApiProvider api={api}>
            <ToastProvider>
              <Navigator signedIn={session.status === "signedIn"} />
              {session.status === "signedIn" && session.locked && <LockScreen />}
            </ToastProvider>
          </ApiProvider>
        </QueryClientProvider>
      </PrefsProvider>
    </SafeAreaProvider>
  );
}

function Navigator({ signedIn }: { signedIn: boolean }) {
  const c = useColors();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.bg);
  }, [c.bg]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          animation: "fade",
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
