// Link a new authenticator: open the otpauth:// link in the authenticator on
// this phone (or copy the setup key), then confirm one code. Used after a
// backup-code sign-in and from Settings.
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorMessage } from "../lib/api";
import { useColors } from "../lib/prefs";
import { Button } from "../ui/Button";
import { CodeInput } from "../ui/CodeInput";
import { T } from "../ui/Text";
import { ErrorText } from "./auth-ui";

export function RelinkPanel({ onDone }: { onDone: () => void }) {
  const c = useColors();
  const [setup, setSetup] = useState<{ secret: string; uri: string; pending: string } | null>(null);
  const [setupError, setSetupError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.security.relinkStart().then(
      (s) => live && setSetup(s),
      () => live && setSetupError(true),
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  async function confirm(v = code) {
    if (v.length < 6 || busy || !setup) return;
    setBusy(true);
    try {
      await api.security.relinkConfirm(setup.pending, v);
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Couldn’t check the code. Try again."));
      setShake((s) => s + 1);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  if (setupError) {
    return (
      <View style={{ gap: 12 }}>
        <ErrorText>Couldn’t create a setup key.</ErrorText>
        <Button
          title="Try again"
          onPress={() => {
            setSetupError(false);
            setAttempt((a) => a + 1);
          }}
        />
      </View>
    );
  }

  const grouped = setup?.secret.match(/.{1,4}/g)?.join(" ") ?? "Generating…";

  return (
    <View style={{ gap: 16 }}>
      <T tone="muted">
        1. Add Kharcha to Ente Auth (or any authenticator app) — open it straight from here, or copy
        the setup key and paste it there.
      </T>
      <Button
        title="Open in authenticator app"
        icon="arrowRight"
        iconEnd
        disabled={!setup}
        onPress={() => {
          if (setup)
            Linking.openURL(setup.uri).catch(() =>
              setError("No authenticator app opened it. Copy the key instead."),
            );
        }}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          backgroundColor: c.bg,
          borderRadius: 16,
          borderWidth: 2,
          borderColor: c.edge,
          padding: 12,
          paddingLeft: 16,
        }}
      >
        <T
          mono
          weight="bold"
          size={17}
          selectable
          accessibilityLabel={`Setup key ${setup?.secret.split("").join(" ") ?? "loading"}`}
          style={{ flex: 1, letterSpacing: 1 }}
        >
          {grouped}
        </T>
        <Button
          variant="secondary"
          title={copied ? "Copied" : "Copy"}
          disabled={!setup}
          onPress={async () => {
            if (!setup) return;
            await Clipboard.setStringAsync(setup.secret);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        />
      </View>
      <CodeInput
        label="2. Enter the code it shows"
        value={code}
        onChange={(v) => {
          setCode(v);
          if (error) setError(null);
        }}
        onComplete={(v) => void confirm(v)}
        invalid={!!error}
        shakeKey={shake}
        disabled={!setup || busy}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        size="lg"
        title="Link authenticator"
        busy={busy}
        disabled={code.length < 6}
        onPress={() => void confirm()}
      />
    </View>
  );
}
