import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiClientError } from "@kharcha/api-client";
import { redirect, useLoaderData, useLocation, useNavigate } from "react-router";
import { CodeInput } from "../components/CodeInput";
import { Icon } from "../components/Icon";
import { RelinkPanel } from "../components/RelinkPanel";
import { useToast } from "../components/Toast";
import { api, queryClient, sessionStarted } from "../lib/api";
import {
  browserName,
  currentUser,
  forgetEmail,
  rememberedEmail,
  rememberEmail,
} from "../lib/session";

export function meta() {
  return [{ title: "Sign in · Kharcha" }];
}

/** Signed in already → Overview. A trusted device for the last email → "Welcome back". */
export async function clientLoader() {
  if (await currentUser()) throw redirect("/");
  const email = rememberedEmail();
  if (!email) return { welcomeBack: null };
  try {
    const { next } = await api.auth.start(email);
    return { welcomeBack: next === "pin" ? email : null };
  } catch {
    return { welcomeBack: null };
  }
}

/** The API's error, or null for network failures. */
const apiError = (err: unknown) => (err instanceof ApiClientError ? err : null);
const device = () => ({ platform: "web" as const, deviceName: browserName() });

type Step =
  | { name: "email"; notice?: string }
  | { name: "totp"; email: string; purpose: "signin" | "reset"; notice?: string }
  | { name: "backup"; email: string }
  | { name: "pin"; email: string; challenge?: string; welcomeBack: boolean }
  | { name: "new-pin"; email: string; challenge: string }
  | { name: "relink"; email: string };

export default function SignIn() {
  const { welcomeBack } = useLoaderData<typeof clientLoader>();
  const location = useLocation();
  const ended = (location.state as { notice?: string } | null)?.notice;
  const [step, setStep] = useState<Step>(() =>
    welcomeBack
      ? { name: "pin", email: welcomeBack, welcomeBack: true }
      : { name: "email", notice: ended },
  );
  const navigate = useNavigate();
  const toast = useToast();

  const finish = (email: string) => {
    rememberEmail(email);
    // Anything cached belonged to the signed-out state.
    queryClient.clear();
    sessionStarted();
    toast({ message: "Signed in" });
    navigate("/", { replace: true });
  };

  return (
    <div className="flex min-h-dvh flex-col px-4 py-6 sm:px-6">
      <header className="mx-auto flex w-full max-w-md items-center justify-between">
        <span className="text-3xl font-extrabold tracking-tight">
          kharcha<span className="text-accent">.</span>
        </span>
      </header>

      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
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
            onNotYou={() => {
              forgetEmail();
              setStep({ name: "email" });
            }}
            onForgot={() => setStep({ name: "totp", email: step.email, purpose: "reset" })}
            onUntrusted={(message) =>
              setStep({ name: "totp", email: step.email, purpose: "signin", notice: message })
            }
            onExpired={() =>
              setStep({ name: "email", notice: "That took a while, so we started over." })
            }
            onDone={(relink) =>
              relink ? setStep({ name: "relink", email: step.email }) : finish(step.email)
            }
          />
        )}
        {step.name === "new-pin" && (
          <NewPinStep
            challenge={step.challenge}
            onExpired={() =>
              setStep({ name: "email", notice: "That took a while, so we started over." })
            }
            onDone={() => finish(step.email)}
          />
        )}
        {step.name === "relink" && <RelinkStep onDone={() => finish(step.email)} />}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Steps                                                               */
/* ------------------------------------------------------------------ */

function StepHeader({
  step,
  title,
  children,
}: {
  step?: string;
  title: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  // Move focus to the new heading only when an input won't take it (screen readers hear the step change).
  return (
    <div className="mb-8">
      {step && <p className="label">{step}</p>}
      <h1
        ref={ref}
        tabIndex={-1}
        className="mt-2 text-4xl leading-[1.05] font-extrabold tracking-tight outline-none sm:text-5xl"
      >
        {title}
      </h1>
      {children && <div className="mt-3 text-lg text-muted">{children}</div>}
    </div>
  );
}

function ErrorText({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-4 flex items-start gap-2 font-medium text-over">
      <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="mb-6 flex items-start gap-2 rounded-2xl bg-raised p-4 font-medium text-near"
    >
      <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function PrimaryButton({
  children,
  busy,
  disabled,
}: {
  children: ReactNode;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      className="press mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-lg font-bold text-on-accent hover:brightness-105 disabled:opacity-60"
    >
      {busy ? "Checking…" : children}
    </button>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex h-11 items-center rounded-xl px-2 font-semibold text-accent underline-offset-4 hover:underline"
    >
      {children}
    </button>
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
  const ids = { input: useId(), err: useId() };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter your email address, like name@example.com.");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const { next } = await api.auth.start(email.trim());
      onNext(email.trim().toLowerCase(), next);
    } catch (err) {
      const e = apiError(err);
      setError(
        e && e.status < 500
          ? (Object.values(e.fields)[0] ?? e.message)
          : "Couldn’t reach Kharcha. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {notice && <Notice>{notice}</Notice>}
      <StepHeader title="Sign in">Your money, your corner of the internet.</StepHeader>
      <label htmlFor={ids.input} className="label">
        Email
      </label>
      <input
        ref={inputRef}
        id={ids.input}
        type="email"
        autoComplete="username"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(null);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? ids.err : undefined}
        placeholder="you@example.com"
        className={`field-focus mt-3 h-16 w-full rounded-2xl border-2 bg-bg px-5 text-xl font-semibold placeholder:font-normal placeholder:text-muted ${
          error ? "border-over" : "border-edge"
        }`}
      />
      {error && <ErrorText id={ids.err}>{error}</ErrorText>}
      <PrimaryButton busy={busy}>
        Continue <Icon name="arrowRight" size={20} strokeWidth={2.6} />
      </PrimaryButton>
    </form>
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
  const ids = { input: useId(), err: useId() };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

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
        setError("Couldn’t check the code. Try again.");
      }
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
      noValidate
    >
      {notice && <Notice>{notice}</Notice>}
      <StepHeader
        step={purpose === "reset" ? "Reset PIN · step 1 of 2" : "Step 2 of 3"}
        title={purpose === "reset" ? "Verify it’s you" : "Authenticator code"}
      >
        Open Ente Auth (or your authenticator app) and enter the 6-digit code for Kharcha.
      </StepHeader>

      <CodeInput
        ref={inputRef}
        id={ids.input}
        label="6-digit code"
        value={code}
        onChange={(v) => {
          setCode(v);
          if (error && !cooldown.active) setError(null);
        }}
        onComplete={(v) => void verify(v)}
        invalid={!!error}
        shakeKey={shake}
        describedBy={error ? ids.err : undefined}
        disabled={cooldown.active}
      />
      {error && (
        <ErrorText id={ids.err}>
          {error}
          {cooldown.active && (
            <span className="tabular block text-ink">Try again in {cooldown.text}.</span>
          )}
        </ErrorText>
      )}

      <PrimaryButton busy={busy} disabled={code.length < 6 || cooldown.active}>
        Verify
      </PrimaryButton>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <LinkButton onClick={onBack}>
          <Icon name="chevronLeft" size={18} className="mr-1" /> Different email
        </LinkButton>
        {purpose === "signin" && <LinkButton onClick={onBackup}>Use a backup code</LinkButton>}
      </div>
    </form>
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
  const ids = { input: useId(), err: useId(), hint: useId() };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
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
            : "Couldn’t check the code. Try again.",
      );
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <StepHeader step="Step 2 of 3" title="Backup code">
        Lost your authenticator? Use one of the 8 codes you saved when you set up Kharcha.
      </StepHeader>
      <label htmlFor={ids.input} className="label">
        Backup code
      </label>
      <input
        ref={inputRef}
        id={ids.input}
        value={code}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={9}
        placeholder="ABCD-1234"
        onChange={(e) => {
          setCode(e.target.value.toUpperCase());
          setError(null);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={[ids.hint, error ? ids.err : ""].join(" ").trim()}
        className={`field-focus mt-3 h-16 w-full rounded-2xl border-2 bg-bg px-5 text-center font-mono text-2xl font-bold tracking-[0.2em] placeholder:text-muted ${
          error ? "border-over" : "border-edge"
        }`}
      />
      <p id={ids.hint} className="mt-3 text-sm text-muted">
        Each code works once. After signing in you’ll link a new authenticator.
      </p>
      {error && <ErrorText id={ids.err}>{error}</ErrorText>}
      <PrimaryButton busy={busy}>Verify</PrimaryButton>
      <div className="mt-6">
        <LinkButton onClick={onBack}>
          <Icon name="chevronLeft" size={18} className="mr-1" /> Use authenticator code
        </LinkButton>
      </div>
    </form>
  );
}

/* ---------- 3. PIN ---------- */

function PinStep({
  email,
  challenge,
  welcomeBack,
  onNotYou,
  onForgot,
  onUntrusted,
  onExpired,
  onDone,
}: {
  email: string;
  challenge?: string;
  welcomeBack: boolean;
  onNotYou: () => void;
  onForgot: () => void;
  onUntrusted: (message: string) => void;
  onExpired: () => void;
  onDone: (relinkRequired: boolean) => void;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const ids = { input: useId(), err: useId() };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  async function verify(value = pin) {
    if (value.length < 6 || busy) return;
    setBusy(true);
    try {
      const { relinkRequired } = await api.auth.pin({
        email,
        challenge,
        pin: value,
        ...device(),
      });
      onDone(relinkRequired);
    } catch (err) {
      setPin("");
      setShake((s) => s + 1);
      const e = apiError(err);
      if (e?.reason === "untrusted") return onUntrusted(e.message);
      if (e?.reason === "expired") return onExpired();
      const left = e?.remaining;
      setError(
        left != null
          ? `Wrong PIN. ${left} ${left === 1 ? "try" : "tries"} left${left <= 2 ? " — after that you’ll need your authenticator" : ""}.`
          : e?.reason === "cooldown"
            ? e.message
            : "Couldn’t check your PIN. Try again.",
      );
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
      noValidate
    >
      {welcomeBack ? (
        <StepHeader title="Welcome back">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-ink">{email}</span>
            <LinkButton onClick={onNotYou}>Not you?</LinkButton>
          </span>
        </StepHeader>
      ) : (
        <StepHeader step="Step 3 of 3" title="Your PIN">
          Six digits. After this, this device is trusted for 180 days.
        </StepHeader>
      )}

      <CodeInput
        ref={inputRef}
        id={ids.input}
        label="6-digit PIN"
        mask
        autoComplete="current-password"
        value={pin}
        onChange={(v) => {
          setPin(v);
          if (error) setError(null);
        }}
        onComplete={(v) => void verify(v)}
        invalid={!!error}
        shakeKey={shake}
        describedBy={error ? ids.err : undefined}
      />
      {error && <ErrorText id={ids.err}>{error}</ErrorText>}

      <PrimaryButton busy={busy} disabled={pin.length < 6}>
        Unlock
      </PrimaryButton>
      <div className="mt-6">
        <LinkButton onClick={onForgot}>Forgot PIN?</LinkButton>
      </div>
    </form>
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
  onDone: () => void;
}) {
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const ids = { input: useId(), err: useId() };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), [first]);

  async function handle(v: string) {
    if (v.length < 6 || busy) return;
    if (first == null) {
      if (/^(\d)\1{5}$/.test(v) || "0123456789".includes(v) || "9876543210".includes(v)) {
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
      await api.auth.resetPin({ challenge, newPin: v, ...device() });
      onDone();
    } catch (err) {
      if (apiError(err)?.reason === "expired") return onExpired();
      setError("Couldn’t save your PIN. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handle(value);
      }}
      noValidate
    >
      <StepHeader step="Reset PIN · step 2 of 2" title={first == null ? "New PIN" : "Confirm PIN"}>
        {first == null ? "Choose 6 digits you’ll remember." : "Enter the same 6 digits again."}
      </StepHeader>
      <CodeInput
        key={first == null ? "a" : "b"}
        ref={inputRef}
        id={ids.input}
        label={first == null ? "New 6-digit PIN" : "Confirm new PIN"}
        mask
        autoComplete="new-password"
        value={value}
        onChange={(v) => {
          setValue(v);
          if (error) setError(null);
        }}
        onComplete={(v) => void handle(v)}
        invalid={!!error}
        shakeKey={shake}
        describedBy={error ? ids.err : undefined}
      />
      {error && <ErrorText id={ids.err}>{error}</ErrorText>}
      <PrimaryButton busy={busy} disabled={value.length < 6}>
        {first == null ? "Next" : "Save PIN"}
      </PrimaryButton>
    </form>
  );
}

/* ---------- After a backup code: link a new authenticator ---------- */

function RelinkStep({ onDone }: { onDone: () => void }) {
  return (
    <div>
      <StepHeader step="One more thing" title="Link a new authenticator">
        You used a backup code, so the old authenticator is switched off. Link a new one now.
      </StepHeader>
      <RelinkPanel onDone={onDone} />
    </div>
  );
}
