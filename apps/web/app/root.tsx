import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/jetbrains-mono";
import "./app.css";

import { ApiProvider } from "@kharcha/api-client/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import { ToastProvider } from "./components/Toast";
import { api, queryClient } from "./lib/api";
import { PREFS_BOOT_SCRIPT, PrefsProvider } from "./lib/prefs";

export function meta() {
  return [{ title: "Kharcha" }, { name: "description", content: "Personal expenses and budgets." }];
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#121212" />
        <meta name="color-scheme" content="dark" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider api={api}>
        <PrefsProvider>
          {/* "user" = follow the OS reduced-motion setting for every Motion animation. */}
          <MotionConfig reducedMotion="user">
            <ToastProvider>
              <Outlet />
            </ToastProvider>
          </MotionConfig>
        </PrefsProvider>
      </ApiProvider>
    </QueryClientProvider>
  );
}

/** Boot screen: pre-rendered into index.html, so it shows before any JS runs. */
export function HydrateFallback() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading Kharcha">
      <div className="flex flex-col items-center gap-6">
        <img src="/icon-192.png" alt="" width={88} height={88} className="rounded-[1.4rem]" />
        <div className="h-1 w-24 overflow-hidden rounded-full bg-raised">
          <div className="boot-bar h-full w-2/5 rounded-full bg-accent" />
        </div>
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: { error: unknown }) {
  const title =
    isRouteErrorResponse(error) && error.status === 404 ? "Page not found" : "Something broke";
  const detail =
    isRouteErrorResponse(error) && error.status === 404
      ? "That page doesn’t exist."
      : "An unexpected error happened. Reloading usually fixes it.";
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6">
      <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
      <p className="text-lg text-muted">{detail}</p>
      <a
        href="/"
        className="press inline-flex h-14 w-fit items-center rounded-2xl bg-accent px-6 font-bold text-on-accent"
      >
        Go to overview
      </a>
    </main>
  );
}
