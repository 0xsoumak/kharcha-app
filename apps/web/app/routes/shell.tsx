import { useEffect } from "react";
import { Logo } from "../components/Logo";
import { NavLink, Outlet, redirect, useNavigate } from "react-router";
import { AddButton, AddEntryProvider, useAddEntry } from "../components/AddEntry";
import { Icon, type IconName } from "../components/Icon";
import { useMe } from "../data/hooks";
import { onSessionEnded, setTimeZone } from "../lib/api";
import { usePrefs } from "../lib/prefs";
import { currentUser } from "../lib/session";

const NAV: { to: string; label: string; icon: IconName; mobile: boolean }[] = [
  { to: "/", label: "Overview", icon: "home", mobile: true },
  { to: "/transactions", label: "Activity", icon: "list", mobile: true },
  { to: "/insights", label: "Insights", icon: "chart", mobile: true },
  { to: "/budgets", label: "Budgets", icon: "target", mobile: true },
  // On phones Settings sits in the top bar, so the tab bar keeps four tabs around Add.
  { to: "/settings", label: "Settings", icon: "sliders", mobile: false },
];
const MOBILE_NAV = NAV.filter((n) => n.mobile);

/** Every app screen needs a session; otherwise go to sign-in. */
export async function clientLoader() {
  const me = await currentUser();
  if (!me) throw redirect("/sign-in");
  setTimeZone(me.settings.timezone);
  return null;
}

export default function Shell() {
  return (
    <AddEntryProvider>
      <ShellLayout />
    </AddEntryProvider>
  );
}

function ShellLayout() {
  useGlobalShortcuts();
  useSessionWatch();

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
      <a
        href="#main"
        className="press fixed top-3 left-3 z-[60] -translate-y-24 rounded-2xl bg-accent px-5 py-3 font-bold text-on-accent focus-visible:translate-y-0"
      >
        Skip to content
      </a>

      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 border-r-2 border-line p-6 lg:flex">
        <Brand />
        <AddButton className="w-full" />
        <nav aria-label="Main">
          <ul className="flex flex-col gap-1.5">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavLink
                  to={n.to}
                  end={n.to === "/"}
                  className={({ isActive }) =>
                    `flex h-12 items-center gap-3 rounded-2xl px-4 text-lg font-semibold ${
                      isActive ? "bg-raised text-ink" : "text-muted hover:bg-surface hover:text-ink"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        name={n.icon}
                        size={22}
                        className={isActive ? "text-accent" : undefined}
                      />
                      {n.label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto">
          <HideAmountsToggle wide />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b-2 border-line bg-bg/90 px-4 py-2 backdrop-blur lg:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            <HideAmountsToggle />
            <NavLink
              to="/settings"
              aria-label="Settings"
              className={({ isActive }) =>
                `press grid size-12 place-items-center rounded-2xl hover:bg-surface ${
                  isActive ? "bg-raised text-accent" : "text-muted hover:text-ink"
                }`
              }
            >
              <Icon name="sliders" size={22} />
            </NavLink>
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="flex-1 px-4 pt-6 pb-32 outline-none sm:px-6 lg:px-10 lg:pt-10 lg:pb-16"
        >
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      <MobileTabBar />
    </div>
  );
}

function Brand() {
  const me = useMe();
  return (
    <div className="flex items-center gap-3">
      <Logo />
      {me.data?.isDev && (
        <span
          className="rounded-lg border-2 border-near px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-near"
          title="Signed in as the dev user — dummy data"
        >
          DEV
        </span>
      )}
    </div>
  );
}

function HideAmountsToggle({ wide = false }: { wide?: boolean }) {
  const { hideAmounts, toggleHideAmounts } = usePrefs();
  return (
    <button
      type="button"
      onClick={toggleHideAmounts}
      aria-pressed={hideAmounts}
      aria-keyshortcuts="H"
      aria-label={wide ? undefined : "Hide amounts"}
      className={`press flex h-12 items-center gap-3 rounded-2xl text-muted hover:bg-surface hover:text-ink ${
        wide ? "px-4 font-semibold" : "w-12 justify-center"
      }`}
    >
      <Icon name={hideAmounts ? "eyeOff" : "eye"} size={22} />
      {wide && (hideAmounts ? "Amounts hidden" : "Hide amounts")}
    </button>
  );
}

/** Phones: a floating pill of tabs, with the round Add button floating beside it. */
function MobileTabBar() {
  const { open } = useAddEntry();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:hidden">
      <div className="mx-auto flex max-w-lg items-center gap-2.5">
        <nav
          aria-label="Main"
          className="pointer-events-auto h-17 flex-1 rounded-full border border-line bg-surface/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur"
        >
          <ul className="flex h-full gap-0.5">
            {MOBILE_NAV.map((n) => (
              <TabItem key={n.to} item={n} />
            ))}
          </ul>
        </nav>
        <button
          type="button"
          onClick={() => open()}
          aria-label="Add entry"
          aria-keyshortcuts="N"
          className="press pointer-events-auto grid size-17 shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-2xl shadow-black/60 hover:brightness-105"
        >
          <Icon name="plus" size={30} strokeWidth={2.8} />
        </button>
      </div>
    </div>
  );
}

function TabItem({ item }: { item: (typeof NAV)[number] }) {
  return (
    <li className="min-w-0 flex-1">
      <NavLink
        to={item.to}
        end={item.to === "/"}
        className={({ isActive }) =>
          `press flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-semibold transition-colors ${
            isActive ? "bg-raised text-ink" : "text-muted hover:text-ink"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon
              name={item.icon}
              size={22}
              strokeWidth={isActive ? 2.6 : undefined}
              className={isActive ? "text-accent" : undefined}
            />
            <span className="max-w-full truncate px-1">{item.label}</span>
          </>
        )}
      </NavLink>
    </li>
  );
}

/** Session expired or revoked mid-use → sign-in ("Welcome back" if still trusted). */
function useSessionWatch() {
  const navigate = useNavigate();
  const me = useMe();
  const { applyHideAmountsDefault } = usePrefs();

  useEffect(
    () =>
      onSessionEnded(() =>
        navigate("/sign-in", {
          replace: true,
          state: { notice: "You were signed out. Sign in again to continue." },
        }),
      ),
    [navigate],
  );

  const settings = me.data?.settings;
  useEffect(() => {
    if (!settings) return;
    setTimeZone(settings.timezone);
    applyHideAmountsDefault(settings.hideAmountsDefault);
  }, [settings, applyHideAmountsDefault]);
}

/** N = new entry, H = hide amounts. Ignored while typing or when a dialog is open. */
function useGlobalShortcuts() {
  const { open, isOpen } = useAddEntry();
  const { toggleHideAmounts } = usePrefs();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isOpen) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const key = e.key.toLowerCase();
      if (key === "n") {
        e.preventDefault();
        open();
      } else if (key === "h") {
        e.preventDefault();
        toggleHideAmounts();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isOpen, toggleHideAmounts]);
}
