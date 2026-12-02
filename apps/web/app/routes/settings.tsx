import { cycleFor, formatDayMonth, type Device } from "@kharcha/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Switch } from "../components/AddEntry";
import { CodeInput } from "../components/CodeInput";
import { Icon } from "../components/Icon";
import { RelinkPanel } from "../components/RelinkPanel";
import { SelectField } from "../components/SelectField";
import { ConfirmSheet, Sheet } from "../components/Sheet";
import { useToast } from "../components/Toast";
import {
  useBackupCodesLeft,
  useDevices,
  useFailToast,
  useMe,
  useRevokeDevice,
  useUpdateSettings,
} from "../data/hooks";
import {
  api,
  endSession,
  errorMessage,
  handleError,
  isSessionEnded,
  today as getToday,
} from "../lib/api";
import { forgetEmail } from "../lib/session";
import { ACCENTS, THEMES, usePrefs } from "../lib/prefs";

export function meta() {
  return [{ title: "Settings · Kharcha" }];
}

export default function Settings() {
  return (
    <div className="flex max-w-3xl flex-col gap-6 lg:gap-8">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Settings</h1>
      <Appearance />
      <BudgetCycle />
      <Link
        to="/settings/categories"
        className="group flex min-h-20 items-center justify-between gap-4 rounded-[2rem] bg-surface px-6 py-5 hover:bg-raised sm:px-8"
      >
        <span>
          <span className="block text-2xl font-extrabold tracking-tight">Categories</span>
          <span className="block text-muted">Emoji, names, fixed or flexible, order</span>
        </span>
        <Icon
          name="arrowRight"
          size={24}
          className="transition-transform group-hover:translate-x-1"
        />
      </Link>
      <Security />
      <Data />
      <Account />
    </div>
  );
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-h`}
      className="flex flex-col gap-6 rounded-[2rem] bg-surface p-6 sm:p-8"
    >
      <div>
        <h2 id={`${id}-h`} className="text-2xl font-extrabold tracking-tight">
          {title}
        </h2>
        {description && <p className="mt-1 text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** A label + hint on the left, a control on the right; stacks on phones. */
function Row({
  title,
  hint,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-t-2 border-line pt-5 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-lg font-semibold">{title}</p>
        {hint && <p className="text-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const secondaryBtn =
  "press inline-flex h-12 items-center justify-center gap-2 rounded-2xl border-2 border-edge px-5 font-semibold hover:border-ink";

/* ------------------------------------------------------------------ */
/* Appearance                                                          */
/* ------------------------------------------------------------------ */

function Appearance() {
  const { theme, accent, hideAmounts, setPrefs } = usePrefs();
  return (
    <Section id="appearance" title="Appearance" description="Saved on this device.">
      <fieldset>
        <legend className="label">Background</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {THEMES.map((t) => (
            <OptionCard
              key={t.id}
              name="theme"
              checked={theme === t.id}
              onChange={() => setPrefs({ theme: t.id })}
            >
              <span
                aria-hidden="true"
                className="size-12 shrink-0 rounded-xl border-2 border-edge"
                style={{ background: t.swatch }}
              />
              <span className="text-lg font-semibold">{t.name}</span>
            </OptionCard>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="label">Accent</legend>
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
          {ACCENTS.map((a) => {
            const checked = accent === a.id;
            return (
              <label
                key={a.id}
                className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl p-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent"
              >
                <input
                  type="radio"
                  name="accent"
                  value={a.id}
                  checked={checked}
                  onChange={() => setPrefs({ accent: a.id })}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`grid size-14 place-items-center rounded-2xl text-[#121212] ${
                    checked ? "ring-4 ring-ink ring-offset-4 ring-offset-surface" : ""
                  }`}
                  style={{ background: a.swatch }}
                >
                  {checked && <Icon name="check" size={24} strokeWidth={3} />}
                </span>
                <span className={`text-sm font-semibold ${checked ? "text-ink" : "text-muted"}`}>
                  {a.name}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl bg-raised px-5 py-3">
        <span>
          <span className="block font-semibold">Hide amounts</span>
          <span className="block text-sm text-muted">Shows ₹ •••• everywhere. Shortcut: H</span>
        </span>
        <Switch checked={hideAmounts} onChange={(v) => setPrefs({ hideAmounts: v })} />
      </label>
      <HideOnNewDevices />
    </Section>
  );
}

/** Account-wide: what “Hide amounts” starts as when you sign in on a new device. */
function HideOnNewDevices() {
  const me = useMe();
  const update = useUpdateSettings();
  const failToast = useFailToast();
  const value = me.data?.settings.hideAmountsDefault ?? false;
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl bg-raised px-5 py-3">
      <span>
        <span className="block font-semibold">Hide amounts on new devices</span>
        <span className="block text-sm text-muted">
          The starting value when you sign in somewhere new. Each device then keeps its own.
        </span>
      </span>
      <Switch
        checked={value}
        onChange={(v) => update.mutate({ hideAmountsDefault: v }, { onError: failToast })}
      />
    </label>
  );
}

function OptionCard({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`field-focus flex min-h-20 cursor-pointer items-center gap-4 rounded-2xl border-2 p-4 transition-colors ${
        checked ? "border-accent bg-raised" : "border-edge hover:border-ink"
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
      <span
        aria-hidden="true"
        className={`ml-auto grid size-7 place-items-center rounded-full border-2 ${checked ? "border-accent bg-accent text-on-accent" : "border-edge"}`}
      >
        {checked && <Icon name="check" size={16} strokeWidth={3} />}
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Budget cycle                                                        */
/* ------------------------------------------------------------------ */

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

function BudgetCycle() {
  const me = useMe();
  const update = useUpdateSettings();
  const toast = useToast();
  const failToast = useFailToast();
  const day = me.data?.settings.cycleStartDay ?? 7;
  const cycle = cycleFor(getToday(), day);

  return (
    <Section
      id="cycle"
      title="Budget cycle"
      description="Your month runs from payday to the day before the next one."
    >
      <Row
        title="Starts on"
        hint={
          <>
            Current cycle:{" "}
            <span className="font-semibold text-ink">
              {formatDayMonth(cycle.start)} – {formatDayMonth(cycle.end)}
            </span>
            {day > 28 && <> · in shorter months it starts on the last day</>}
          </>
        }
      >
        <SelectField
          label="Cycle start day"
          value={String(day)}
          onChange={(v) =>
            update.mutate(
              { cycleStartDay: Number(v) },
              {
                onSuccess: () =>
                  toast({ message: `Cycles now start on the ${ordinal(Number(v))}` }),
                onError: failToast,
              },
            )
          }
          className="w-full sm:w-48"
          hideLabel
          options={Array.from({ length: 31 }, (_, i) => ({
            value: String(i + 1),
            label: `${ordinal(i + 1)} of the month`,
          }))}
        />
      </Row>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Security                                                            */
/* ------------------------------------------------------------------ */

const rtf = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });
function ago(iso: string) {
  const mins = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (Math.abs(mins) < 60) return Math.abs(mins) < 2 ? "Active now" : rtf.format(mins, "minute");
  const hrs = Math.round(mins / 60);
  if (Math.abs(hrs) < 24) return rtf.format(hrs, "hour");
  return rtf.format(Math.round(hrs / 24), "day");
}

function Security() {
  const me = useMe();
  const update = useUpdateSettings();
  const codesLeft = useBackupCodesLeft();
  const failToast = useFailToast();
  const [open, setOpen] = useState<null | "pin" | "codes" | "relink">(null);
  const toast = useToast();
  const lock = me.data?.settings.autoLockSeconds ?? 60;

  return (
    <Section id="security" title="Security">
      <Devices />

      <div className="flex flex-col gap-5">
        <Row title="PIN" hint="Six digits, asked on every sign-in.">
          <button type="button" onClick={() => setOpen("pin")} className={secondaryBtn}>
            Change PIN
          </button>
        </Row>
        <Row
          title="Backup codes"
          hint={
            codesLeft.data != null ? (
              <span
                className={codesLeft.data.remaining <= 2 ? "font-semibold text-near" : undefined}
              >
                {codesLeft.data.remaining} of 8 left · use one if you lose your authenticator
              </span>
            ) : (
              "Use one if you lose your authenticator"
            )
          }
        >
          <button type="button" onClick={() => setOpen("codes")} className={secondaryBtn}>
            New codes
          </button>
        </Row>
        <Row title="Authenticator app" hint="Switch phones or apps.">
          <button type="button" onClick={() => setOpen("relink")} className={secondaryBtn}>
            Re-link
          </button>
        </Row>
        <Row
          title="Android app lock"
          hint="Fingerprint again after the app is in the background this long."
        >
          <SelectField
            label="Android auto-lock"
            value={String(lock)}
            onChange={(v) => update.mutate({ autoLockSeconds: Number(v) }, { onError: failToast })}
            className="w-full sm:w-48"
            hideLabel
            options={[
              { value: "0", label: "Immediately" },
              { value: "30", label: "30 seconds" },
              { value: "60", label: "1 minute" },
              { value: "300", label: "5 minutes" },
            ]}
          />
        </Row>
      </div>

      <ChangePinSheet open={open === "pin"} onOpenChange={(o) => setOpen(o ? "pin" : null)} />
      <BackupCodesSheet open={open === "codes"} onOpenChange={(o) => setOpen(o ? "codes" : null)} />
      <Sheet
        open={open === "relink"}
        onOpenChange={(o) => setOpen(o ? "relink" : null)}
        title="Re-link authenticator"
        description="Your old authenticator stops working once this is done."
      >
        <RelinkPanel
          compact
          onDone={() => {
            setOpen(null);
            toast({ message: "New authenticator linked" });
          }}
        />
      </Sheet>
    </Section>
  );
}

function Devices() {
  const devices = useDevices();
  const navigate = useNavigate();
  const toast = useToast();
  const [revoking, setRevoking] = useState<Device | null>(null);
  const revokeDevice = useRevokeDevice();

  async function revoke() {
    if (!revoking) return;
    try {
      const { signedOut } = await revokeDevice.mutateAsync(revoking.id);
      setRevoking(null);
      if (signedOut) {
        // This device is no longer trusted: the next sign-in starts from the email.
        forgetEmail();
        endSession({ notify: false });
        navigate("/sign-in", { replace: true });
        return;
      }
      toast({ message: `${revoking.name} signed out` });
    } catch (err) {
      setRevoking(null);
      toast({ message: errorMessage(err, "Couldn’t sign that device out. Try again.") });
    }
  }
  const busy = revokeDevice.isPending;

  return (
    <div>
      <h3 className="label">Trusted devices</h3>
      {devices.isPending ? (
        <div className="mt-3 h-40 animate-pulse rounded-2xl bg-raised" aria-busy="true" />
      ) : devices.isError ? (
        <p role="alert" className="mt-3 text-muted">
          Couldn’t load your devices.{" "}
          <button
            type="button"
            onClick={() => void devices.refetch()}
            className="font-semibold text-accent underline"
          >
            Try again
          </button>
        </p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {(devices.data ?? []).map((d) => (
            <li
              key={d.id}
              className="flex items-center gap-3 border-b-2 border-line py-3 last:border-b-0"
            >
              <span
                aria-hidden="true"
                className="grid size-11 shrink-0 place-items-center rounded-2xl bg-raised text-2xl"
              >
                {d.platform === "android" ? "📱" : "💻"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="truncate">{d.name}</span>
                  {d.current && (
                    <span className="rounded-md bg-accent px-1.5 py-0.5 font-mono text-[0.7rem] font-bold tracking-wider text-on-accent">
                      THIS DEVICE
                    </span>
                  )}
                </p>
                <p className="text-sm text-muted">
                  {d.platform === "android" ? "Android app" : "Web"} · {ago(d.lastSeenAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevoking(d)}
                aria-label={`Sign out ${d.name}`}
                className="press h-11 shrink-0 rounded-xl px-3 font-semibold text-over hover:bg-raised"
              >
                Sign out
              </button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmSheet
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={revoking?.current ? "Sign out this device?" : `Sign out ${revoking?.name}?`}
        description={
          revoking?.current
            ? "You’ll need your email, authenticator code and PIN to sign in here again."
            : "It’s signed out right away. Signing in there again will need your authenticator code."
        }
        confirmLabel="Sign out"
        onConfirm={() => void revoke()}
        busy={busy}
      />
    </div>
  );
}

function ChangePinSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [stage, setStage] = useState<"current" | "new" | "confirm">("current");
  const [values, setValues] = useState({ current: "", next: "" });
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const ids = { input: useId(), err: useId() };

  const reset = () => {
    setStage("current");
    setValues({ current: "", next: "" });
    setValue("");
    setError(null);
  };

  const fail = (message: string, back?: typeof stage) => {
    setError(message);
    setShake((s) => s + 1);
    setValue("");
    if (back) setStage(back);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  async function handle(v: string) {
    if (v.length < 6 || busy) return;
    setError(null);
    if (stage === "current") {
      setValues((s) => ({ ...s, current: v }));
      setValue("");
      setStage("new");
    } else if (stage === "new") {
      if (/^(\d)\1{5}$/.test(v) || "0123456789".includes(v) || "9876543210".includes(v)) {
        return fail("That’s easy to guess. Avoid repeated or sequential digits.");
      }
      setValues((s) => ({ ...s, next: v }));
      setValue("");
      setStage("confirm");
    } else {
      if (v !== values.next) return fail("Those didn’t match. Enter your new PIN again.", "new");
      setBusy(true);
      try {
        await api.security.changePin(values.current, v);
        onOpenChange(false);
        reset();
        toast({ message: "PIN changed" });
      } catch (err) {
        // A 5th wrong PIN signs this device out.
        if (isSessionEnded(err)) return handleError(err);
        fail(errorMessage(err, "Couldn’t change your PIN."), "current");
      } finally {
        setBusy(false);
      }
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const labels = { current: "Current PIN", new: "New PIN", confirm: "Confirm new PIN" };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
      title="Change PIN"
      description={`Step ${stage === "current" ? 1 : stage === "new" ? 2 : 3} of 3`}
      initialFocus={inputRef}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handle(value);
        }}
        className="flex flex-col gap-4"
      >
        <CodeInput
          key={stage}
          ref={inputRef}
          id={ids.input}
          label={labels[stage]}
          mask
          autoComplete={stage === "current" ? "current-password" : "new-password"}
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
        {error && (
          <p id={ids.err} role="alert" className="flex items-center gap-2 font-medium text-over">
            <Icon name="alert" size={20} className="shrink-0" />
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || value.length < 6}
          className="press h-14 rounded-2xl bg-accent text-lg font-bold text-on-accent disabled:opacity-60"
        >
          {busy ? "Saving…" : stage === "confirm" ? "Change PIN" : "Next"}
        </button>
      </form>
    </Sheet>
  );
}

function BackupCodesSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [pin, setPin] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const ids = { input: useId(), err: useId() };

  async function generate(v = pin) {
    if (v.length < 6 || busy) return;
    setBusy(true);
    try {
      setCodes((await api.security.regenerateBackupCodes(v)).codes);
      void qc.invalidateQueries({ queryKey: ["backup-codes-left"] });
    } catch (err) {
      if (isSessionEnded(err)) return handleError(err);
      setError(errorMessage(err, "Couldn’t make new codes. Try again."));
      setShake((s) => s + 1);
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!codes) return;
    const text = `Kharcha backup codes — each works once.\nGenerated ${new Date().toLocaleString("en-IN")}\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: "kharcha-backup-codes.txt",
    });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setPin("");
          setCodes(null);
          setError(null);
        }
      }}
      title={codes ? "Save these codes" : "New backup codes"}
      description={
        codes
          ? "Each code works once. Keep them somewhere safe — they won’t be shown again."
          : "Your old codes stop working. Enter your PIN to continue."
      }
      initialFocus={inputRef}
    >
      {codes ? (
        <div className="flex flex-col gap-4">
          <ol
            className="grid grid-cols-2 gap-2 rounded-2xl bg-bg p-4 font-mono text-lg font-semibold tracking-wider"
            aria-label="Backup codes"
          >
            {codes.map((c) => (
              <li key={c} className="rounded-xl bg-raised px-3 py-2 text-center">
                {c}
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard?.writeText(codes.join("\n")).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                })
              }
              className={`${secondaryBtn} flex-1`}
            >
              {copied ? "Copied" : "Copy all"}
            </button>
            <button type="button" onClick={download} className={`${secondaryBtn} flex-1`}>
              Download .txt
            </button>
          </div>
          <span className="sr-only" aria-live="polite">
            {copied ? "Codes copied" : ""}
          </span>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="press h-14 rounded-2xl bg-accent text-lg font-bold text-on-accent"
          >
            I’ve saved them
          </button>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
          className="flex flex-col gap-4"
        >
          <CodeInput
            ref={inputRef}
            id={ids.input}
            label="Your PIN"
            mask
            autoComplete="current-password"
            value={pin}
            onChange={(v) => {
              setPin(v);
              if (error) setError(null);
            }}
            onComplete={(v) => void generate(v)}
            invalid={!!error}
            shakeKey={shake}
            describedBy={error ? ids.err : undefined}
          />
          {error && (
            <p id={ids.err} role="alert" className="flex items-center gap-2 font-medium text-over">
              <Icon name="alert" size={20} className="shrink-0" />
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || pin.length < 6}
            className="press h-14 rounded-2xl bg-accent text-lg font-bold text-on-accent disabled:opacity-60"
          >
            {busy ? "Generating…" : "Generate new codes"}
          </button>
        </form>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Data + account                                                      */
/* ------------------------------------------------------------------ */

function Data() {
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function download() {
    setBusy(true);
    try {
      const csv = await api.exportCsv();
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), {
        href: url,
        download: `kharcha-${getToday()}.csv`,
      });
      a.click();
      URL.revokeObjectURL(url);
      toast({ message: "Export downloaded" });
    } catch {
      toast({ message: "Couldn’t export. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section id="data" title="Your data">
      <Row title="Export to CSV" hint="Every entry — opens in Excel, Sheets or Numbers.">
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy}
          className={`${secondaryBtn} disabled:opacity-60`}
        >
          {busy ? "Preparing…" : "Download CSV"}
        </button>
      </Row>
    </Section>
  );
}

function Account() {
  const me = useMe();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    try {
      setBusy(true);
      await api.auth.logout();
    } catch {
      // Signed out locally either way; the session also expires on its own.
    }
    endSession({ notify: false });
    navigate("/sign-in", { replace: true });
  }

  return (
    <Section id="account" title="Account">
      <Row
        title={
          <span className="flex flex-wrap items-center gap-2">
            {me.data?.email ?? "…"}
            {me.data?.isDev && (
              <span className="rounded-lg border-2 border-near px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-near">
                DEV
              </span>
            )}
          </span>
        }
        hint={
          me.data?.isDev ? "Dev user — dummy data, separate from your real account." : undefined
        }
      >
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={busy}
          className="press inline-flex h-12 items-center justify-center rounded-2xl bg-raised px-5 font-semibold text-over hover:bg-line disabled:opacity-60"
        >
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </Row>
    </Section>
  );
}
