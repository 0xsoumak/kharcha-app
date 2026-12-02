// The app lock: fingerprint on launch and after `autoLockSeconds` in the
// background. "Use PIN" checks the Kharcha PIN with the server (this phone's
// device token + PIN → a fresh session), so wrong PINs count toward the
// 5-strikes lockout exactly like signing in.
import { ApiClientError } from "@kharcha/api-client";
import * as LocalAuthentication from "expo-local-authentication";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, ScrollView, type TextInputInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, isNetworkError } from "../lib/api";
import { useColors } from "../lib/prefs";
import { endSession, renewSession, setAuthenticating, unlock } from "../lib/session";
import { rememberedEmail } from "../lib/tokens";
import { Button } from "../ui/Button";
import { CodeInput } from "../ui/CodeInput";
import { Brand } from "../ui/Screen";
import { T } from "../ui/Text";
import { ErrorText, pinErrorText } from "./auth-ui";
import { thisDevice } from "./device";

type Bio = "checking" | "ready" | "none";

export function LockScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const email = rememberedEmail();
  const [bio, setBio] = useState<Bio>("checking");
  const [bioError, setBioError] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const pinRef = useRef<TextInputInstance>(null);

  const promptFingerprint = useCallback(async () => {
    setBioError(null);
    setAuthenticating(true);
    try {
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock Kharcha",
        cancelLabel: "Use PIN",
        disableDeviceFallback: true,
        biometricsSecurityLevel: "strong",
      });
      if (r.success) return unlock();
      if (r.error === "lockout") setBioError("Too many tries. Use your PIN.");
      else if (!["user_cancel", "system_cancel", "app_cancel"].includes(r.error))
        setBioError("Fingerprint didn’t work. Try again or use your PIN.");
      pinRef.current?.focus();
    } finally {
      setAuthenticating(false);
    }
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      // Only strong (class 3) biometrics, i.e. fingerprint — not 2D face unlock.
      const ok =
        (await LocalAuthentication.hasHardwareAsync()) &&
        (await LocalAuthentication.getEnrolledLevelAsync()) >=
          LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG;
      if (!live) return;
      setBio(ok ? "ready" : "none");
      if (ok) void promptFingerprint();
      else pinRef.current?.focus();
    })();
    return () => {
      live = false;
    };
  }, [promptFingerprint]);

  async function verifyPin(value = pin) {
    if (value.length < 6 || busy || !email) return;
    setBusy(true);
    try {
      const res = await api.auth.pin({ email, pin: value, ...thisDevice() });
      if (res.tokens) await renewSession(email, res.tokens);
      else unlock();
    } catch (err) {
      setPin("");
      setShake((s) => s + 1);
      const e = err instanceof ApiClientError ? err : null;
      if (e?.reason === "untrusted") {
        void endSession({
          notice: "Too many wrong PINs. Sign in with your authenticator code.",
        });
        return;
      }
      setPinError(
        isNetworkError(err)
          ? "Checking your PIN needs a connection. Use your fingerprint, or try again when you’re online."
          : pinErrorText(e),
      );
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await api.auth.logout().catch(() => {});
    await endSession();
  }

  return (
    <View
      accessibilityViewIsModal
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: c.bg,
      }}
    >
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 24,
            paddingHorizontal: 20,
            gap: 24,
          }}
        >
          <Brand />
          <View style={{ flex: 1, justifyContent: "center", gap: 24 }}>
            <View style={{ gap: 8 }}>
              <T size={40} weight="extrabold" accessibilityRole="header">
                Locked
              </T>
              <T size={17} tone="muted">
                {email ?? "Kharcha"}
              </T>
            </View>

            {bio === "ready" && (
              <View>
                <Button
                  size="lg"
                  icon="fingerprint"
                  title="Unlock with fingerprint"
                  onPress={() => void promptFingerprint()}
                />
                {bioError ? <ErrorText>{bioError}</ErrorText> : null}
              </View>
            )}

            {bio !== "checking" && (
              <View>
                <CodeInput
                  ref={pinRef}
                  label={bio === "ready" ? "Or use your PIN" : "Your PIN"}
                  mask
                  value={pin}
                  onChange={(v) => {
                    setPin(v);
                    if (pinError) setPinError(null);
                  }}
                  onComplete={(v) => void verifyPin(v)}
                  invalid={!!pinError}
                  shakeKey={shake}
                  disabled={busy}
                />
                {pinError ? <ErrorText>{pinError}</ErrorText> : null}
                {busy ? (
                  <T tone="muted" style={{ marginTop: 12 }}>
                    Checking…
                  </T>
                ) : null}
              </View>
            )}
          </View>

          <Button
            variant="ghost"
            title="Sign out"
            onPress={() => void signOut()}
            style={{ alignSelf: "flex-start" }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
