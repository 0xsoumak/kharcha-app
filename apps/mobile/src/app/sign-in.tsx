// Sign-in: email → authenticator code → PIN, like the web. A phone that's
// still trusted for the last email opens on "Welcome back" (PIN only).
// Forgot PIN and lost-authenticator (backup code → re-link) are here too.
import { ApiClientError } from "@kharcha/api-client";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, ScrollView, type TextInputInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorText, Notice, StepHeader, isWeakPin, pinErrorText } from "../features/auth-ui";
import { thisDevice } from "../features/device";
import { RelinkPanel } from "../features/RelinkPanel";
import { api } from "../lib/api";
import { useColors } from "../lib/prefs";
import { clearNotice, startSession, useSession } from "../lib/session";
import { forgetEmail, presentDeviceFor, rememberedEmail, saveSignIn } from "../lib/tokens";
import { Button } from "../ui/Button";
import { CodeInput } from "../ui/CodeInput";
import { Field } from "../ui/Field";
import { OfflineBanner } from "../ui/OfflineBanner";
import { Brand } from "../ui/Screen";
import { T } from "../ui/Text";

const apiError = (err: unknown) => (err instanceof ApiClientError ? err : null);
const NETWORK = "Couldn’t reach Kharcha. Check your connection and try again.";
const RESTARTED = "That took a while, so we started over.";

type Tokens = { device: string; session: string };
type Step =
  | { name: "checking" }
  | { name: "email"; notice?: string }
  | { name: "totp"; email: string; purpose: "signin" | "reset"; notice?: string }
  | { name: "backup"; email: string }
  | { name: "pin"; email: string; challenge?: string; welcomeBack: boolean; notice?: string }
  | { name: "new-pin"; email: string; challenge: string }
  | { name: "relink"; email: string; tokens: Tokens };

export default function SignIn() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { notice } = useSession();
  // Why the session ended (e.g. "You were signed out"): kept here for the
  // first step, and cleared from the store so it shows only once.
  const [signedOutNotice] = useState(notice);
  const [step, setStep] = useState<Step>(() =>
    rememberedEmail() ? { name: "checking" } : { name: "email", notice: signedOutNotice },
  );

  useEffect(() => {
    if (notice) clearNotice();
  }, [notice]);

  // Trusted for the last email? Then it's PIN only.
  useEffect(() => {
    const email = rememberedEmail();
    if (step.name !== "checking" || !email) return;
    let live = true;
    void (async () => {
      await presentDeviceFor(email);
      const next = await api.auth.start(email).then(
        (r) => r.next,
        () => "totp" as const,
      );
      if (!live) return;
      setStep(
        next === "pin"
          ? { name: "pin", email, welcomeBack: true, notice: signedOutNotice }
          : { name: "email", notice: signedOutNotice },
      );
    })();
    return () => {
      live = false;
    };
  }, [step.name, signedOutNotice]);

  const finish = (email: string, tokens: Tokens | undefined) => {
    if (!tokens) throw new Error("Sign-in finished without tokens.");
    void startSession(email, tokens);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: insets.top }}>
        <OfflineBanner />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: insets.bottom + 24,
          }}
        >
          <Brand />
          <View style={{ flex: 1, justifyContent: "center", paddingVertical: 32 }}>
            {step.name === "checking" && <T tone="muted">One moment…</T>}
            {step.name === "email" && (
              <EmailStep
                notice={step.notice}
                onNext={(email, next) =>
                  setStep(
                    next === "pin"
                      ? { name: "pin", email, welcomeBack: false }
                      : { name: "totp", email, purpose: "signin" },
                  )
                }
              />
            )}
            {step.name === "totp" && (
              <TotpStep
                key={step.purpose}
                email={step.email}
                purpose={step.purpose}
                notice={step.notice}
                onBack={() => setStep({ name: "email" })}
                onBackup={() => setStep({ name: "backup", email: step.email })}
                onNext={(challenge) =>
                  setStep(
                    step.purpose === "reset"
                      ? { name: "new-pin", email: step.email, challenge }
                      : { name: "pin", email: step.email, challenge, welcomeBack: false },
                  )
                }
              />
            )}
            {step.name === "backup" && (
              <BackupStep
                email={step.email}
                onBack={() => setStep({ name: "totp", email: step.email, purpose: "signin" })}
                onNext={(challenge) =>
                  setStep({ name: "pin", email: step.email, challenge, welcomeBack: false })
                }
              />
            )}
            {step.name === "pin" && (
              <PinStep
                email={step.email}
                challenge={step.challenge}
                welcomeBack={step.welcomeBack}
                notice={step.notice}
                onNotYou={() => {
                  void forgetEmail();
                  setStep({ name: "email" });
                }}
                onForgot={() => setStep({ name: "totp", email: step.email, purpose: "reset" })}
                onUntrusted={(message) =>
                  setStep({ name: "totp", email: step.email, purpose: "signin", notice: message })
                }
                onExpired={() => setStep({ name: "email", notice: RESTARTED })}
                onDone={async (relink, tokens) => {
                  if (!relink) return finish(step.email, tokens);
                  // Signed in, but link a new authenticator before going in.
                  if (tokens) await saveSignIn(step.email, tokens);
                  if (tokens) setStep({ name: "relink", email: step.email, tokens });
                }}
              />
            )}
            {step.name === "new-pin" && (
              <NewPinStep
                challenge={step.challenge}
                onExpired={() => setStep({ name: "email", notice: RESTARTED })}
                onDone={(tokens) => finish(step.email, tokens)}
              />
            )}
            {step.name === "relink" && (
              <View>
                <StepHeader step="One more thing" title="Link a new authenticator">
                  You used a backup code, so the old authenticator is switched off. Link a new one
                  now.
                </StepHeader>
                <RelinkPanel onDone={() => finish(step.email, step.tokens)} />
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ---------- 1. Email ---------- */

function EmailStep({
  notice,
  onNext,
}: {
  notice?: string;
  onNext: (email: string, next: "totp" | "pin") => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<TextInputInstance>(null);

  async function submit() {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter your email address, like name@example.com.");
      ref.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await presentDeviceFor(value);
      const { next } = await api.auth.start(value);
      onNext(value, next);
    } catch (err) {
      const e = apiError(err);
      setError(e && e.status < 500 ? (Object.values(e.fields)[0] ?? e.message) : NETWORK);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      {notice ? <Notice>{notice}</Notice> : null}
      <StepHeader title="Sign in">Your money, your corner of the internet.</StepHeader>
      <Field
        ref={ref}
        label="Email"
        big
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setError(null);
        }}
        error={error}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="username"
        placeholder="you@example.com"
        returnKeyType="next"
        onSubmitEditing={() => void submit()}
      />
      <Button
        size="lg"
        title="Continue"
        icon="arrowRight"
        iconEnd
        busy={busy}
        onPress={() => void submit()}
        style={{ marginTop: 24 }}
      />
    </View>
  );
}

/* ---------- 2. Authenticator code ---------- */

function useCountdown(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  const left = until ? Math.max(0, until - now) : 0;
  const mm = Math.floor(left / 60_000);
  const ss = Math.floor((left % 60_000) / 1000);
  return { active: left > 0, text: `${mm}:${String(ss).padStart(2, "0")}` };
}

function TotpStep({
  email,
  purpose,
  notice,
  onBack,
  onBackup,
  onNext,
}: {
  email: string;
  purpose: "signin" | "reset";
  notice?: string;
  onBack: () => void;
  onBackup: () => void;
  onNext: (challenge: string) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const cooldown = useCountdown(cooldownUntil);

  async function verify(value = code) {
    if (value.length < 6 || busy || cooldown.active) return;
    setBusy(true);
    try {
      const { challenge } = await api.auth.totp({ email, code: value, purpose });
      onNext(challenge);
    } catch (err) {
      setCode("");
      setShake((s) => s + 1);
      const e = apiError(err);
      if (e?.reason === "cooldown") {
        setCooldownUntil(e.retryAt ? Date.parse(e.retryAt) : null);
        setError(e.message);
      } else if (e && e.status < 500) {
        const left = e.remaining;
        setError(
          left != null && left <= 3
            ? `${e.message} ${left} ${left === 1 ? "try" : "tries"} left before a 15-minute pause.`
            : e.message,
        );
      } else {
        setError(NETWORK);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      {notice ? <Notice>{notice}</Notice> : null}
      <StepHeader
        step={purpose === "reset" ? "Reset PIN · step 1 of 2" : "Step 2 of 3"}
        title={purpose === "reset" ? "Verify it’s you" : "Authenticator code"}
      >
        Open Ente Auth (or your authenticator app) and enter the 6-digit code for Kharcha.
      </StepHeader>
      <CodeInput
        label="6-digit code"
        autoFocus
        value={code}
        onChange={(v) => {
          setCode(v);
          if (error && !cooldown.active) setError(null);
        }}
        onComplete={(v) => void verify(v)}
        invalid={!!error}
        shakeKey={shake}
        disabled={cooldown.active}
      />
      {error ? (
        <ErrorText>
          {error}
          {cooldown.active ? ` Try again in ${cooldown.text}.` : ""}
        </ErrorText>
      ) : null}
      <Button
        size="lg"
        title="Verify"
        busy={busy}
        busyTitle="Checking…"
        disabled={code.length < 6 || cooldown.active}
        onPress={() => void verify()}
        style={{ marginTop: 24 }}
      />
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          marginTop: 16,
        }}
      >
        <Button variant="ghost" icon="chevronLeft" title="Different email" onPress={onBack} />
        {purpose === "signin" && (
          <Button variant="ghost" title="Use a backup code" onPress={onBackup} />
        )}
      </View>
    </View>
  );
}

/* ---------- 2b. Backup code ---------- */

function BackupStep({
  email,
  onBack,
  onNext,
}: {
  email: string;
  onBack: () => void;
  onNext: (challenge: string) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (code.replace(/[^A-Za-z0-9]/g, "").length !== 8) {
      setError("Backup codes have 8 characters, like ABCD-1234.");
      return;
    }
    setBusy(true);
    try {
      const { challenge } = await api.auth.backupCode({ email, code });
      onNext(challenge);
    } catch (err) {
      const e = apiError(err);
      setError(
        e?.reason === "cooldown"
          ? e.message
          : e && e.status < 500
            ? "That backup code didn’t work, or it’s already been used."
            : NETWORK,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <StepHeader step="Step 2 of 3" title="Backup code">
        Lost your authenticator? Use one of the 8 codes you saved when you set up Kharcha.
      </StepHeader>
      <Field
        label="Backup code"
        big
        autoFocus
        value={code}
        onChangeText={(v) => {
          setCode(v.toUpperCase());
          setError(null);
        }}
        error={error}
        hint="Each code works once. After signing in you’ll link a new authenticator."
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={9}
        placeholder="ABCD-1234"
        style={{ textAlign: "center", letterSpacing: 4 }}
        onSubmitEditing={() => void submit()}
      />
      <Button
        size="lg"
        title="Verify"
        busy={busy}
        busyTitle="Checking…"
        onPress={() => void submit()}
        style={{ marginTop: 24 }}
      />
      <Button
        variant="ghost"
        icon="chevronLeft"
        title="Use authenticator code"
        onPress={onBack}
        style={{ alignSelf: "flex-start", marginTop: 16 }}
      />
    </View>
  );
}

/* ---------- 3. PIN ---------- */

function PinStep({
  email,
  challenge,
  welcomeBack,
  notice,
  onNotYou,
  onForgot,
  onUntrusted,
  onExpired,
  onDone,
}: {
  email: string;
  challenge?: string;
  welcomeBack: boolean;
  notice?: string;
  onNotYou: () => void;
  onForgot: () => void;
  onUntrusted: (message: string) => void;
  onExpired: () => void;
  onDone: (relinkRequired: boolean, tokens: Tokens | undefined) => void | Promise<void>;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  async function verify(value = pin) {
    if (value.length < 6 || busy) return;
    setBusy(true);
    try {
      const { relinkRequired, tokens } = await api.auth.pin({
        email,
        challenge,
        pin: value,
        ...thisDevice(),
      });
      await onDone(relinkRequired, tokens);
    } catch (err) {
      setPin("");
      setShake((s) => s + 1);
      const e = apiError(err);
      if (e?.reason === "untrusted") return onUntrusted(e.message);
      if (e?.reason === "expired") return onExpired();
      setError(e ? pinErrorText(e) : NETWORK);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      {notice ? <Notice>{notice}</Notice> : null}
      {welcomeBack ? (
        <StepHeader title="Welcome back">
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <T size={17} weight="semibold">
              {email}
            </T>
            <Button variant="ghost" title="Not you?" onPress={onNotYou} />
          </View>
        </StepHeader>
      ) : (
        <StepHeader step="Step 3 of 3" title="Your PIN">
          Six digits. After this, this phone is trusted for 180 days.
        </StepHeader>
      )}
      <CodeInput
        label="6-digit PIN"
        mask
        autoFocus
        value={pin}
        onChange={(v) => {
          setPin(v);
          if (error) setError(null);
        }}
        onComplete={(v) => void verify(v)}
        invalid={!!error}
        shakeKey={shake}
        disabled={busy}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        size="lg"
        title="Unlock"
        busy={busy}
        busyTitle="Checking…"
        disabled={pin.length < 6}
        onPress={() => void verify()}
        style={{ marginTop: 24 }}
      />
      <Button
        variant="ghost"
        title="Forgot PIN?"
        onPress={onForgot}
        style={{ alignSelf: "flex-start", marginTop: 16 }}
      />
    </View>
  );
}

/* ---------- Forgot PIN: choose a new one ---------- */

function NewPinStep({
  challenge,
  onExpired,
  onDone,
}: {
  challenge: string;
  onExpired: () => void;
  onDone: (tokens: Tokens | undefined) => void;
}) {
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  async function handle(v: string) {
    if (v.length < 6 || busy) return;
    if (first == null) {
      if (isWeakPin(v)) {
        setError("That’s easy to guess. Avoid repeated or sequential digits.");
        setShake((s) => s + 1);
        setValue("");
        return;
      }
      setFirst(v);
      setValue("");
      setError(null);
      return;
    }
    if (v !== first) {
      setError("Those didn’t match. Enter your new PIN again.");
      setShake((s) => s + 1);
      setFirst(null);
      setValue("");
      return;
    }
    setBusy(true);
    try {
      const { tokens } = await api.auth.resetPin({ challenge, newPin: v, ...thisDevice() });
      onDone(tokens);
    } catch (err) {
      if (apiError(err)?.reason === "expired") return onExpired();
      setError(apiError(err) ? "Couldn’t save your PIN. Try again." : NETWORK);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <StepHeader step="Reset PIN · step 2 of 2" title={first == null ? "New PIN" : "Confirm PIN"}>
        {first == null ? "Choose 6 digits you’ll remember." : "Enter the same 6 digits again."}
      </StepHeader>
      <CodeInput
        key={first == null ? "a" : "b"}
        label={first == null ? "New 6-digit PIN" : "Confirm new PIN"}
        mask
        autoFocus
        value={value}
        onChange={(v) => {
          setValue(v);
          if (error) setError(null);
        }}
        onComplete={(v) => void handle(v)}
        invalid={!!error}
        shakeKey={shake}
        disabled={busy}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        size="lg"
        title={first == null ? "Next" : "Save PIN"}
        busy={busy}
        disabled={value.length < 6}
        onPress={() => void handle(value)}
        style={{ marginTop: 24 }}
      />
    </View>
  );
}
