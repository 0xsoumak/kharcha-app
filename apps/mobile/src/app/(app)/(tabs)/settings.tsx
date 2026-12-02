// Settings: appearance (this phone), budget cycle, security (devices, PIN,
// backup codes, authenticator, app lock), CSV export, account.
import { ApiClientError } from "@kharcha/api-client";
import {
  queryKeys,
  useBackupCodesLeft,
  useDevices,
  useMe,
  useRevokeDevice,
  useUpdateSettings,
} from "@kharcha/api-client/react";
import { AUTO_LOCK_OPTIONS, type Device } from "@kharcha/shared";
import { useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState, type ReactNode } from "react";
import { Pressable, Switch, View } from "react-native";
import { ErrorText, isWeakPin, pinErrorText } from "../../../features/auth-ui";
import { RelinkPanel } from "../../../features/RelinkPanel";
import { api, errorMessage, isSessionEnded } from "../../../lib/api";
import { usePrefs } from "../../../lib/prefs";
import { endSession } from "../../../lib/session";
import { ACCENTS, THEMES } from "../../../lib/theme";
import { Button } from "../../../ui/Button";
import { Card, Skeleton } from "../../../ui/Card";
import { Chip } from "../../../ui/Chip";
import { CodeInput } from "../../../ui/CodeInput";
import { Icon } from "../../../ui/Icon";
import { DevBadge, Screen } from "../../../ui/Screen";
import { Sheet } from "../../../ui/Sheet";
import { T } from "../../../ui/Text";
import { useToast } from "../../../ui/Toast";

const LOCK_LABELS: Record<number, string> = {
  0: "Immediately",
  30: "30 seconds",
  60: "1 minute",
  300: "5 minutes",
};

/** Direct `api` calls skip the query cache, so they report an ended session themselves. */
function failed(err: unknown, toast: ReturnType<typeof useToast>, fallback: string) {
  if (isSessionEnded(err)) {
    void endSession({ notice: "You were signed out. Sign in again to continue." });
    return;
  }
  toast({ message: errorMessage(err, fallback) });
}

export default function Settings() {
  return (
    <Screen title="Settings">
      <Appearance />
      <BudgetCycle />
      <Security />
      <Data />
      <Account />
    </Screen>
  );
}

/* ---------- layout bits ---------- */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 18 }}>
      <T size={22} weight="extrabold" accessibilityRole="header">
        {title}
      </T>
      {children}
    </Card>
  );
}

function Row({
  title,
  hint,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        {typeof title === "string" ? (
          <T size={17} weight="semibold">
            {title}
          </T>
        ) : (
          title
        )}
        {typeof hint === "string" ? (
          <T size={14} tone="muted">
            {hint}
          </T>
        ) : (
          hint
        )}
      </View>
      {children}
    </View>
  );
}

function ToggleRow({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors: c } = usePrefs();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      accessibilityHint={hint}
      onPress={() => onChange(!value)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T size={17} weight="semibold">
          {title}
        </T>
        {hint ? (
          <T size={14} tone="muted">
            {hint}
          </T>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        importantForAccessibility="no"
        trackColor={{ false: c.raised, true: c.accent }}
        thumbColor={value ? c.onAccent : c.muted}
      />
    </Pressable>
  );
}

const Wrap = ({ children, label }: { children: ReactNode; label: string }) => (
  <View
    accessibilityRole="radiogroup"
    accessibilityLabel={label}
    style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
  >
    {children}
  </View>
);

/* ---------- Appearance ---------- */

function Appearance() {
  const { theme, accent, hideAmounts, setPrefs, colors: c } = usePrefs();
  const me = useMe();
  const update = useUpdateSettings();
  const toast = useToast();
  return (
    <Section title="Appearance">
      <Row title="Background" hint="This phone only.">
        <Wrap label="Background">
          {THEMES.map((t) => (
            <Chip
              key={t.id}
              label={t.name}
              selected={theme === t.id}
              onPress={() => setPrefs({ theme: t.id })}
            />
          ))}
        </Wrap>
      </Row>
      <Row title="Accent">
        <Wrap label="Accent">
          {ACCENTS.map((a) => (
            <Pressable
              key={a.id}
              accessibilityRole="radio"
              accessibilityLabel={a.name}
              accessibilityState={{ checked: accent === a.id }}
              onPress={() => setPrefs({ accent: a.id })}
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                backgroundColor: a.swatch,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 3,
                borderColor: accent === a.id ? c.ink : "transparent",
              }}
            >
              {accent === a.id && (
                <Icon name="check" size={22} color={c.onAccent} strokeWidth={3} />
              )}
            </Pressable>
          ))}
        </Wrap>
      </Row>
      <ToggleRow
        title="Hide amounts"
        hint="On this phone. Also the eye button at the top."
        value={hideAmounts}
        onChange={(v) => setPrefs({ hideAmounts: v, hideAmountsSet: true })}
      />
      <ToggleRow
        title="Hide amounts on new devices"
        hint="Where a newly signed-in device starts."
        value={me.data?.settings.hideAmountsDefault ?? false}
        onChange={(v) =>
          update.mutate(
            { hideAmountsDefault: v },
            { onError: (e) => failed(e, toast, "Couldn’t save. Try again.") },
          )
        }
      />
    </Section>
  );
}

/* ---------- Budget cycle ---------- */

function BudgetCycle() {
  const me = useMe();
  const update = useUpdateSettings();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const day = me.data?.settings.cycleStartDay ?? 7;
  return (
    <Section title="Budget cycle">
      <Row
        title={`Starts on day ${day}`}
        hint="Each cycle runs from this day of the month (or the month’s last day, if shorter)."
      >
        <Button
          variant="secondary"
          title="Change start day"
          onPress={() => setOpen(true)}
          style={{ alignSelf: "flex-start" }}
        />
      </Row>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Cycle start day"
        description="Totals and limits regroup around the new day."
      >
        <Wrap label="Day of the month">
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <View key={d} style={{ width: 56 }}>
              <Chip
                label={String(d)}
                accessibilityLabel={`Day ${d}`}
                selected={d === day}
                onPress={() =>
                  update.mutate(
                    { cycleStartDay: d },
                    {
                      onSuccess: () => {
                        setOpen(false);
                        toast({ message: `Cycles now start on day ${d}` });
                      },
                      onError: (e) => failed(e, toast, "Couldn’t save. Try again."),
                    },
                  )
                }
              />
            </View>
          ))}
        </Wrap>
      </Sheet>
    </Section>
  );
}

/* ---------- Security ---------- */

function Security() {
  const me = useMe();
  const update = useUpdateSettings();
  const codesLeft = useBackupCodesLeft();
  const toast = useToast();
  const [open, setOpen] = useState<null | "pin" | "codes" | "relink">(null);
  const lock = me.data?.settings.autoLockSeconds ?? 60;

  return (
    <Section title="Security">
      <Devices />
      <Row title="App lock" hint="Fingerprint again after Kharcha is in the background this long.">
        <Wrap label="App lock">
          {AUTO_LOCK_OPTIONS.map((s) => (
            <Chip
              key={s}
              label={LOCK_LABELS[s] ?? `${s} s`}
              selected={lock === s}
              onPress={() =>
                update.mutate(
                  { autoLockSeconds: s },
                  { onError: (e) => failed(e, toast, "Couldn’t save. Try again.") },
                )
              }
            />
          ))}
        </Wrap>
      </Row>
      <Row title="PIN" hint="Six digits, asked on every sign-in and when fingerprint isn’t used.">
        <Button
          variant="secondary"
          title="Change PIN"
          onPress={() => setOpen("pin")}
          style={{ alignSelf: "flex-start" }}
        />
      </Row>
      <Row
        title="Backup codes"
        hint={
          codesLeft.data ? (
            <T size={14} tone={codesLeft.data.remaining <= 2 ? "near" : "muted"}>
              {codesLeft.data.remaining} of 8 left · use one if you lose your authenticator
            </T>
          ) : (
            "Use one if you lose your authenticator"
          )
        }
      >
        <Button
          variant="secondary"
          title="New codes"
          onPress={() => setOpen("codes")}
          style={{ alignSelf: "flex-start" }}
        />
      </Row>
      <Row title="Authenticator app" hint="Switch phones or apps.">
        <Button
          variant="secondary"
          title="Re-link"
          onPress={() => setOpen("relink")}
          style={{ alignSelf: "flex-start" }}
        />
      </Row>

      <ChangePinSheet open={open === "pin"} onClose={() => setOpen(null)} />
      <BackupCodesSheet open={open === "codes"} onClose={() => setOpen(null)} />
      <Sheet
        open={open === "relink"}
        onClose={() => setOpen(null)}
        title="Re-link authenticator"
        description="Your old authenticator stops working once this is done."
      >
        {open === "relink" && (
          <RelinkPanel
            onDone={() => {
              setOpen(null);
              toast({ message: "New authenticator linked" });
            }}
          />
        )}
      </Sheet>
    </Section>
  );
}

function ago(iso: string) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 2) return "active now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function Devices() {
  const { colors: c } = usePrefs();
  const devices = useDevices();
  const revokeDevice = useRevokeDevice();
  const toast = useToast();
  const [revoking, setRevoking] = useState<Device | null>(null);

  async function revoke() {
    if (!revoking) return;
    try {
      const { signedOut } = await revokeDevice.mutateAsync(revoking.id);
      setRevoking(null);
      if (signedOut) {
        // This phone is no longer trusted: the next sign-in starts from the email.
        await endSession({ forget: true });
        return;
      }
      toast({ message: `${revoking.name} signed out` });
    } catch (err) {
      setRevoking(null);
      toast({ message: errorMessage(err, "Couldn’t sign that device out. Try again.") });
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <T label accessibilityRole="header">
        Trusted devices
      </T>
      {devices.isPending ? (
        <Skeleton height={140} radius={16} />
      ) : devices.isError ? (
        <T tone="muted">Couldn’t load devices. Pull down to retry.</T>
      ) : (
        devices.data.map((d, i) => (
          <View
            key={d.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingVertical: 10,
              borderBottomWidth: i === devices.data.length - 1 ? 0 : 2,
              borderColor: c.line,
            }}
          >
            <View
              importantForAccessibility="no-hide-descendants"
              style={{
                width: 44,
                height: 44,
                borderRadius: 16,
                backgroundColor: c.raised,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <T size={22}>{d.platform === "android" ? "📱" : "💻"}</T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="semibold" numberOfLines={1}>
                {d.name}
                {d.current ? (
                  <T mono size={11} weight="bold" tone="accent">
                    {"  "}THIS DEVICE
                  </T>
                ) : null}
              </T>
              <T size={14} tone="muted">
                {d.platform === "android" ? "Android app" : "Web"} · {ago(d.lastSeenAt)}
              </T>
            </View>
            <Button
              variant="ghost"
              title="Sign out"
              accessibilityLabel={`Sign out ${d.name}`}
              onPress={() => setRevoking(d)}
              style={{ paddingHorizontal: 8 }}
            />
          </View>
        ))
      )}
      <Sheet
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title={revoking?.current ? "Sign out this phone?" : `Sign out ${revoking?.name ?? ""}?`}
        description={
          revoking?.current
            ? "You’ll need your email, authenticator code and PIN to sign in here again."
            : "It’s signed out right away. Signing in there again will need your authenticator code."
        }
      >
        <Button
          size="lg"
          variant="danger"
          title="Sign out"
          busy={revokeDevice.isPending}
          onPress={() => void revoke()}
        />
        <Button variant="secondary" title="Cancel" onPress={() => setRevoking(null)} />
      </Sheet>
    </View>
  );
}

function ChangePinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [stage, setStage] = useState<"current" | "new" | "confirm">("current");
  const [values, setValues] = useState({ current: "", next: "" });
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStage("current");
    setValues({ current: "", next: "" });
    setValue("");
    setError(null);
  };
  const close = () => {
    reset();
    onClose();
  };
  const wrong = (message: string) => {
    setError(message);
    setShake((s) => s + 1);
    setValue("");
  };

  async function handle(v: string) {
    if (v.length < 6 || busy) return;
    if (stage === "current") {
      setValues({ current: v, next: "" });
      setStage("new");
      setValue("");
      return;
    }
    if (stage === "new") {
      if (isWeakPin(v)) return wrong("That’s easy to guess. Avoid repeated or sequential digits.");
      if (v === values.current) return wrong("Pick a PIN different from your current one.");
      setValues((x) => ({ ...x, next: v }));
      setStage("confirm");
      setValue("");
      return;
    }
    if (v !== values.next) {
      setStage("new");
      return wrong("Those didn’t match. Enter your new PIN again.");
    }
    setBusy(true);
    try {
      await api.security.changePin(values.current, v);
      toast({ message: "PIN changed" });
      close();
    } catch (err) {
      if (isSessionEnded(err)) {
        close();
        void endSession({ notice: "Too many wrong PINs. Sign in with your authenticator code." });
        return;
      }
      const e = err instanceof ApiClientError ? err : null;
      setStage("current");
      wrong(
        e?.reason === "invalid" || e?.remaining != null
          ? pinErrorText(e)
          : errorMessage(err, "Couldn’t change your PIN. Try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  const label =
    stage === "current" ? "Current PIN" : stage === "new" ? "New 6-digit PIN" : "Confirm new PIN";

  return (
    <Sheet open={open} onClose={close} title="Change PIN">
      <CodeInput
        key={stage}
        label={label}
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
        title={stage === "confirm" ? "Save PIN" : "Next"}
        busy={busy}
        disabled={value.length < 6}
        onPress={() => void handle(value)}
      />
    </Sheet>
  );
}

function BackupCodesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [pin, setPin] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const close = () => {
    setPin("");
    setCodes(null);
    setError(null);
    onClose();
  };

  async function generate(v = pin) {
    if (v.length < 6 || busy) return;
    setBusy(true);
    try {
      setCodes((await api.security.regenerateBackupCodes(v)).codes);
      void qc.invalidateQueries({ queryKey: queryKeys.backupCodesLeft });
    } catch (err) {
      if (isSessionEnded(err)) {
        close();
        void endSession({ notice: "Too many wrong PINs. Sign in with your authenticator code." });
        return;
      }
      const e = err instanceof ApiClientError ? err : null;
      setError(
        e?.remaining != null
          ? pinErrorText(e)
          : errorMessage(err, "Couldn’t make new codes. Try again."),
      );
      setShake((s) => s + 1);
      setPin("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title="New backup codes"
      description={
        codes
          ? "Save these somewhere safe (a password manager). Each works once. They won’t be shown again."
          : "Your old codes stop working. Enter your PIN to make 8 new ones."
      }
    >
      {codes ? (
        <>
          <View accessibilityRole="list" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {codes.map((code) => (
              <View key={code} style={{ width: "47%" }}>
                <T mono weight="bold" size={18} selectable style={{ letterSpacing: 1.5 }}>
                  {code}
                </T>
              </View>
            ))}
          </View>
          <Button
            variant="secondary"
            title={copied ? "Copied" : "Copy all"}
            onPress={async () => {
              await Clipboard.setStringAsync(codes.join("\n"));
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          />
          <Button size="lg" title="I’ve saved them" onPress={close} />
        </>
      ) : (
        <>
          <CodeInput
            label="Your PIN"
            mask
            autoFocus
            value={pin}
            onChange={(v) => {
              setPin(v);
              if (error) setError(null);
            }}
            onComplete={(v) => void generate(v)}
            invalid={!!error}
            shakeKey={shake}
            disabled={busy}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button
            size="lg"
            title="Make new codes"
            busy={busy}
            disabled={pin.length < 6}
            onPress={() => void generate()}
          />
        </>
      )}
    </Sheet>
  );
}

/* ---------- Data ---------- */

function Data() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function exportCsv() {
    setBusy(true);
    try {
      const csv = await api.exportCsv();
      const file = new File(Paths.cache, `kharcha-${new Date().toISOString().slice(0, 10)}.csv`);
      if (file.exists) file.delete();
      file.create();
      file.write(csv);
      await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Export CSV" });
    } catch (err) {
      failed(err, toast, "Couldn’t export. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Data">
      <Row title="Export CSV" hint="Every entry, to save or open in a spreadsheet.">
        <Button
          variant="secondary"
          title="Export"
          busy={busy}
          busyTitle="Exporting…"
          onPress={() => void exportCsv()}
          style={{ alignSelf: "flex-start" }}
        />
      </Row>
      <T size={14} tone="muted">
        Categories are managed on the web (Budgets → Manage categories).
      </T>
    </Section>
  );
}

/* ---------- Account ---------- */

function Account() {
  const me = useMe();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    // Signed out on the phone either way; the session also expires on its own.
    await api.auth.logout().catch(() => {});
    await endSession();
  }

  return (
    <Section title="Account">
      <Row
        title={
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <T size={17} weight="semibold">
              {me.data?.email ?? "…"}
            </T>
            <DevBadge />
          </View>
        }
        hint={
          me.data?.isDev ? "Dev user — dummy data, separate from your real account." : undefined
        }
      >
        <Button
          variant="danger"
          title="Sign out"
          busy={busy}
          busyTitle="Signing out…"
          onPress={() => void signOut()}
          style={{ alignSelf: "flex-start" }}
        />
      </Row>
    </Section>
  );
}
