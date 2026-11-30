import { useEffect, useId, useState, type ReactNode } from "react";
import { api, errorMessage } from "../lib/api";
import { CodeInput } from "./CodeInput";
import { Icon } from "./Icon";

function ErrorText({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2 font-medium text-over">
      <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Link a new authenticator: show a setup key, confirm one code. Used after a backup-code sign-in and in Settings. */ export function RelinkPanel({
  onDone,
  compact = false,
}: {
  onDone: () => void;
  compact?: boolean;
}) {
  const [setup, setSetup] = useState<{ secret: string; pending: string } | null>(null);
  const [setupError, setSetupError] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const ids = { input: useId(), err: useId() };

  useEffect(() => {
    api.security.relinkStart().then(setSetup, () => setSetupError(true));
  }, []);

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

  const grouped = setup?.secret.match(/.{1,4}/g)?.join(" ") ?? "";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void confirm();
      }}
      noValidate
      className="flex flex-col gap-6"
    >
      <ol className={`flex flex-col gap-3 ${compact ? "" : "text-lg"}`}>
        <li className="flex gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised font-mono text-sm font-bold">
            1
          </span>
          <span>
            In Ente Auth, tap <strong>+</strong> → <strong>Enter a setup key</strong>.
          </span>
        </li>
        <li className="flex gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-raised font-mono text-sm font-bold">
            2
          </span>
          <span>Name it “Kharcha” and paste this key:</span>
        </li>
      </ol>
      <div className="flex items-center gap-2 rounded-2xl bg-bg p-2 pl-4">
        <code
          className="min-w-0 flex-1 font-mono text-base font-semibold tracking-wider break-all"
          aria-label="Setup key"
        >
          {setup
            ? grouped
            : setupError
              ? "Couldn’t create a key. Reload to try again."
              : "Generating…"}
        </code>
        <button
          type="button"
          disabled={!setup}
          onClick={() => {
            if (!setup) return;
            void navigator.clipboard?.writeText(setup.secret).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
          className="press h-11 shrink-0 rounded-xl bg-raised px-4 font-semibold hover:bg-line"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? "Setup key copied" : ""}
      </span>
      <CodeInput
        id={ids.input}
        label="3. Enter the code it shows"
        value={code}
        onChange={(v) => {
          setCode(v);
          if (error) setError(null);
        }}
        onComplete={(v) => void confirm(v)}
        invalid={!!error}
        shakeKey={shake}
        describedBy={error ? ids.err : undefined}
      />
      {error && <ErrorText id={ids.err}>{error}</ErrorText>}
      <button
        type="submit"
        disabled={busy || code.length < 6}
        className="press flex h-14 w-full items-center justify-center rounded-2xl bg-accent text-lg font-bold text-on-accent disabled:opacity-60"
      >
        {busy ? "Checking…" : "Link authenticator"}
      </button>
    </form>
  );
}
