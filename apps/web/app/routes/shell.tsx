import { useEffect } from "react";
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
  { to: "/budgets", label: "Budgets", icon: "target", mobile: true },
  { to: "/settings", label: "Settings", icon: "sliders", mobile: true },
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
        <div className="mt-auto flex flex-col gap-3">
          <HideAmountsToggle wide />
          <Greeting />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b-2 border-line bg-bg/90 px-4 py-2 backdrop-blur lg:hidden">
          <Brand />
          <HideAmountsToggle />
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
      <span className="text-3xl font-extrabold tracking-tight">
        kharcha<span className="text-accent">.</span>
      </span>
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

function MobileTabBar() {
  const { open } = useAddEntry();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid h-20 max-w-lg grid-cols-5 items-center px-2">
        {MOBILE_NAV.slice(0, 2).map((n) => (
          <TabItem key={n.to} item={n} />
        ))}
        <li className="grid place-items-center">
          <button
            type="button"
            onClick={() => open()}
            aria-label="Add entry"
            className="press grid size-16 place-items-center rounded-[1.4rem] bg-accent text-on-accent shadow-lg"
          >
            <Icon name="plus" size={30} strokeWidth={2.8} />
          </button>
        </li>
        {MOBILE_NAV.slice(2).map((n) => (
          <TabItem key={n.to} item={n} />
        ))}
      </ul>
    </nav>
  );
}

function TabItem({ item }: { item: (typeof NAV)[number] }) {
  return (
    <li className="grid place-items-center">
      <NavLink
        to={item.to}
        end={item.to === "/"}
        className={({ isActive }) =>
          `flex h-16 w-full flex-col items-center justify-center gap-1 rounded-2xl text-xs font-semibold ${
            isActive ? "text-ink" : "text-muted"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <span
              className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${
                isActive ? "bg-raised text-accent" : ""
              }`}
            >
              <Icon name={item.icon} size={22} />
            </span>
            {item.label}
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

/** A small time-of-day hello at the foot of the sidebar. */
function Greeting() {
  const hour = new Date().getHours();
  const [hello, line] =
    hour < 5
      ? ["Up late", "Rest well — the numbers will keep."]
      : hour < 12
        ? ["Good morning", "A fresh day, a fresh start."]
        : hour < 17
          ? ["Good afternoon", "Small spends add up. You’ve got this."]
          : hour < 21
            ? ["Good evening", "A quick look before the day ends?"]
            : ["Good night", "Another day logged. Nicely done."];
  return (
    <div>
      <p className="font-bold">{hello} 👋</p>
      <p className="mt-0.5 text-sm text-muted">{line}</p>
    </div>
  );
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
