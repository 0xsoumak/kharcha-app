# Kharcha — Architecture Plan (v1)

Personal expense tracking and simple budgeting. One web app, one Android app, one Cloudflare backend.
This document covers architecture only; visual design lives in the design canvas.

---

## 1. Goals and constraints

| Goal | What it means for the architecture |
|---|---|
| Stay on Cloudflare **free tier** | Workers Free: 100,000 requests/day, **10 ms CPU per request**. Static asset requests are free and unlimited. No paid add-ons. |
| Fast and optimized | No SSR, static web bundle, small dependency set, SQL aggregation in D1, lazy-loaded charts. |
| UX and accessibility first | Accessible primitives (Base UI), reduced-motion support, automated a11y checks in CI. |
| Single owner | No public sign-up. Users are created from the command line. |
| Android only | No iOS. Installed directly from an Expo build link, no Play Store. |
| Online-only (v1) | No offline sync. Clear error and retry when the network is unavailable. |

---

## 2. Scope

### v1 — Foundations
- Manual entry of **expenses, income and investments**: the bigger spends, logged by hand (no accounts, transfers, refunds or recurring rules — kept simple on purpose)
- Categories (defaults + editable, fixed/flexible, archivable)
- Payment method on every entry: Cash, UPI, Card, Bank, Other
- **Budget cycles starting on payday (7th)**, configurable
- Flexible budgeting: optional overall cap + optional per-category soft limits
- Cycle summary, pace and month-end forecast
- Auth: email → authenticator code (new devices) → PIN; fingerprint unlock on Android
- Hide-amounts toggle
- CSV export
- Two users in one database: `prod` (real) and `dev` (dummy data)
- CI/CD for web + API and Android

### Later phases
- Insights page (multi-cycle analytics: cycle-over-cycle, daily rhythm, weekdays, payment methods)
- AI entry ("spent 500 on dinner tonight") via Workers AI
- Investments
- Receipt / screenshot parsing
- Offline-first mobile

---

## 3. Tech stack

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Language | TypeScript everywhere |
| API | Hono on Cloudflare Workers |
| Database | Cloudflare D1 + Drizzle ORM (schema, typed queries, migrations) |
| Validation | Zod schemas shared by API, web and mobile |
| API client | Hono RPC client (`hc`) — end-to-end types, no codegen |
| Data fetching | TanStack Query (web and mobile) |
| Web | React + React Router v8 in **SPA mode** (no SSR), Vite |
| Web UI | Base UI + Tailwind CSS + Motion |
| Mobile | Expo (React Native) + Expo Router |
| Mobile UI | React Native `StyleSheet` with the same colour tokens as web (`apps/mobile/src/lib/theme.ts`, kept equal to `tokens.css` by a test) + Reanimated |
| Charts | d3 modules for maths only (`d3-scale`, `d3-shape`, `d3-sankey`) in `packages/charts`; drawn as SVG by React on web and `react-native-svg` on Android. d3 never touches the DOM. Every chart has keyboard/tap reading, a live text readout and a table view. |
| Mobile security | `expo-local-authentication` (fingerprint), `expo-secure-store` (tokens), `expo-screen-capture` (hide content in recents / block screenshots) |
| Auth | Custom (no auth library): TOTP + PIN + device trust |
| Mobile builds | EAS Build (APK) + EAS Update (over-the-air JS updates) |
| CI/CD | GitHub Actions |
| Testing | Vitest (+ Cloudflare Workers Vitest pool for the API), Playwright + axe for web |

---

## 4. Repository structure

```
kharcha/
├─ apps/
│  ├─ api/            Hono Worker — API, auth, D1 access; also serves the web build as static assets
│  ├─ web/            React Router v7 SPA (builds to static files)
│  └─ mobile/         Expo Android app
├─ packages/
│  ├─ shared/         Zod schemas, types, money/date/cycle helpers, default categories, constants
│  ├─ api-client/     Typed Hono RPC client + TanStack Query hooks (used by web and mobile)
│  ├─ charts/         Chart layouts (pure functions on d3: data → scales, paths, positions), shared by web + mobile
│  ├─ db/             Drizzle schema, migrations, seed + reset scripts
│  └─ config/         tsconfig, eslint, tailwind preset (design tokens), prettier
├─ scripts/           CLI: create user, reset dev data, backup
├─ .github/workflows/ CI/CD pipelines
├─ turbo.json
└─ pnpm-workspace.yaml
```

---

## 5. Deployment topology

```
                    ┌──────────────────────────────────────────────┐
  Browser ─────────▶│  Worker: kharcha.<account>.workers.dev       │
                    │   • /*      → static web build (free)        │
  Android app ─────▶│   • /api/*  → Hono API (counts as requests)  │──▶ D1: kharcha
  (Expo APK)        └──────────────────────────────────────────────┘
```

- **One Worker serves both the web app and the API.** Static files are served by Workers Static Assets with SPA fallback; only `/api/*` runs Worker code (`run_worker_first: ["/api/*"]`).
- Same origin for web + API → no CORS, simple secure cookies.
- **No custom domain required.** Runs on the free `workers.dev` subdomain.
- Android app calls the same `/api/*` using bearer tokens.
- Secrets (Worker secrets, never in code or CI): `PIN_PEPPER`, `TOTP_ENC_KEY`, `TOKEN_HMAC_KEY`.

---

## 6. Environments and users

- **One D1 database** in Cloudflare, containing two users:
  - `prod` — real data, starts empty from the current cycle
  - `dev` — realistic dummy data (≈3 cycles of transactions, budgets under/near/over limit, mixed payment methods, some no-spend days)
- Every table carries `user_id`; every query is scoped to the authenticated user. The two users never see each other's data.
- Users are flagged `is_dev`; clients show a persistent **DEV** badge when signed in as the dev user.
- **Local development** uses the same remote D1 (`remote = true` on the binding); test by signing in as the dev user. There is no local copy, so a migration is live once `pnpm db:migrate` runs. Automated tests use their own throwaway databases (SQLite for API tests, a scratch local D1 for e2e).
- Scripts:
  - `pnpm kharcha:create-user --email … --env prod|dev` — creates user, sets PIN, shows TOTP QR, confirms a code, prints backup codes
  - `pnpm kharcha:seed-dev [--reset]` — wipes and re-seeds **only** the dev user (CLI only, never exposed via API)

---

## 7. Data model (D1 / SQLite)

All money is stored as **integer paise**. All "calendar" dates are local dates in `Asia/Kolkata` (`YYYY-MM-DD`). Timestamps are UTC ISO strings.

### Identity and security

| Table | Key columns |
|---|---|
| `users` | id, email (unique), is_dev, pin_hash, totp_secret_enc, totp_last_step, pin_failures, created_at |
| `devices` | id, user_id, token_hash, name (e.g. "Pixel 8"), platform (web/android), trusted_until, last_seen_at, revoked_at |
| `sessions` | id, user_id, device_id, token_hash, expires_at, idle_expires_at, created_at |
| `backup_codes` | id, user_id, code_hash, used_at |
| `challenges` | id, user_id, token_hash, purpose (signin/reset), relink, expires_at — single-use, 5 min, from a TOTP/backup code to the PIN step |
| `auth_attempts` | key (`totp:<email HMAC>` / `ip:<ip>`), window_start, count, locked_until |

### Settings

| Table | Key columns |
|---|---|
| `settings` | user_id, cycle_start_day (always 1: calendar months; not user-editable), timezone (default Asia/Kolkata), currency (INR), auto_lock_seconds (default 60), hide_amounts_default |

### Money

| Table | Key columns |
|---|---|
| `categories` | id, user_id, name, kind (expense/income/investment), nature (fixed/flexible), icon, color_token, sort, archived_at |
| `transactions` | id, user_id, type (expense/income/investment — investment is money put away: never counts as spending, reduces Kept), amount_paise (always > 0), category_id, payment_method (cash/upi/card/bank/other), note, occurred_on, source (manual; later: ai), raw_input, created_at, updated_at, deleted_at |
| `budgets` | id, user_id, category_id (null = overall cap), amount_paise, effective_from_cycle (cycle start date), created_at |

### Rules
- **Categories are archived, never deleted** once they have transactions.
- **Budgets are effective-dated:** the limit for a cycle is the latest row with `effective_from_cycle <= cycle`. Changing a limit never rewrites history.
- **Soft delete:** deleting a transaction sets `deleted_at` (powers Undo). A daily purge removes rows deleted more than 30 days ago.

### Indexes
- `transactions (user_id, occurred_on) WHERE deleted_at IS NULL`
- `transactions (user_id, category_id, occurred_on)`
- `budgets (user_id, category_id, effective_from_cycle)`
- `devices (token_hash)`, `sessions (token_hash)`

---

## 8. Budget cycles and calculations

- A **cycle** is a calendar month: 1 Nov – 30 Nov. Identified by its start date (`2026-11-01`). The cycle engine still takes any start day (`cycle_start_day`), but the app no longer offers the choice.
- If the start day doesn't exist in a month (e.g. 31), the cycle starts on the month's last day.
- All cycle math lives in `packages/shared` so web, mobile and API agree.

Per cycle, computed in SQL (aggregations, never row-by-row in JS):
- **Spent** = sum of expenses (investments never count)
- **Income** = sum of income
- **Invested** = sum of investments, plus per-category ("where") totals
- **Kept** = income − spent − invested
- **Per-category spent** vs. effective budget
- **Steady pace (today)** = days elapsed ÷ days in cycle — used to flag "ahead of pace"
- **Forecast (likely by cycle end)** = fixed-category spend so far + (flexible spend so far ÷ days elapsed × days in cycle)
- Running daily total (for the pace chart)

---

## 9. Authentication

### Factors
1. **Email** — identifies the user
2. **Authenticator code (TOTP)** — proves possession, required on new/untrusted devices. Works with Ente Auth or any RFC 6238 app (6 digits, 30 s, SHA-1, ±1 step tolerance, replay-protected via `totp_last_step`)
3. **6-digit PIN** — required on every sign-in
4. **Fingerprint (Android)** — local unlock on a trusted device, PIN as fallback

### Flows
- **First setup (CLI):** create user → set PIN → scan QR in Ente Auth → confirm one code → save 8 backup codes.
- **New device:** email → authenticator code → PIN → device becomes trusted.
- **Trusted device (web):** "Welcome back" → PIN only.
- **Trusted device (Android):** fingerprint on app open and after `auto_lock_seconds` in background; "Use PIN" fallback.
- **Forgot PIN:** authenticator code → set new PIN.
- **Lost authenticator:** one backup code → re-link a new authenticator.
- **Lost everything:** reset via CLI (owner has infra access).

### Limits and lockouts
- 5 wrong PINs → device loses trust; authenticator code required again.
- 5 wrong authenticator codes in 15 min → 15-minute cooldown.
- Per-IP throttling on all auth endpoints. Counters stored in `auth_attempts` (D1).
- Responses never reveal whether an email exists.

### Secrets and tokens (all CPU-cheap, fits the 10 ms limit)
- **PIN:** `HMAC-SHA256(PIN_PEPPER, user_id ‖ pin)`, constant-time compare. Protection relies on the server-side pepper + lockouts (slow hashing adds nothing for a 6-digit PIN and would break the CPU limit).
- **TOTP secret:** AES-GCM encrypted with `TOTP_ENC_KEY`.
- **Device and session tokens:** 32 random bytes; only `HMAC(TOKEN_HMAC_KEY, token)` is stored.
- **Backup codes:** stored hashed, single-use.

### Sessions
| | Web | Android |
|---|---|---|
| Transport | Cookies: `HttpOnly; Secure; SameSite=Strict; Path=/api` | `Authorization: Bearer` |
| Device trust | 180 days, refreshed on use | 180 days, refreshed on use |
| Session | 30 min idle / 12 h absolute → PIN again | 30 days; app access gated by local fingerprint/PIN lock |
| Storage | Browser cookies | `expo-secure-store` (Android Keystore-encrypted, excluded from backups); using them is gated by the fingerprint/PIN app lock |

- Mutating requests require a custom header (`X-Kharcha: 1`) in addition to SameSite cookies (CSRF defence).
- Users can list and revoke devices; revoking kills that device's sessions immediately.

---

## 10. API (Hono, `/api`)

### Auth
| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/start` | `{ email }` → next step (`totp` or `pin` if device trusted) |
| POST | `/auth/totp` | `{ email, code }` → short-lived challenge |
| POST | `/auth/backup-code` | `{ email, code }` → challenge (and forces authenticator re-link) |
| POST | `/auth/pin` | `{ challenge \| device, pin }` → session (+ device token if new) |
| POST | `/auth/pin/reset` | `{ challenge, newPin }` after a "reset" TOTP challenge (Forgot PIN) → session |
| POST | `/auth/logout` | End session |
| GET | `/auth/me` | Current user, `is_dev`, settings |

### Security settings
| Method | Path | Purpose |
|---|---|---|
| GET / DELETE | `/devices`, `/devices/:id` | List / revoke trusted devices |
| POST | `/security/pin` | Change PIN (requires current PIN) |
| GET / POST | `/security/backup-codes` | Unused count / regenerate (needs PIN) |
| POST | `/security/totp/relink`, `/relink/confirm` | New secret + encrypted `pending` copy → confirm with one code from the new app |

### Data
| Method | Path | Purpose |
|---|---|---|
| GET | `/transactions` | Filters: cycle or custom date range, type, category, method, min amount, search; cursor pagination |
| POST | `/transactions` | Create |
| PATCH | `/transactions/:id` | Edit |
| DELETE | `/transactions/:id` | Soft delete |
| POST | `/transactions/:id/restore` | Undo |
| GET / POST / PATCH | `/categories`, `/categories/:id` | Manage; archive via PATCH (`?archived=include` lists archived too) |
| PUT | `/categories/order` | Reorder one group within its own sort slots |
| DELETE | `/categories/:id` | Only while unused (no entries, even soft-deleted); otherwise 409 → archive |
| GET | `/budgets?cycle=` | Effective budgets for a cycle |
| PUT | `/budgets` | Set limit (writes new effective-dated row) |
| GET | `/summary?cycle=` | Totals, per-category, pace, forecast, running daily total |
| GET | `/insights/cycles?cycle=&count=` | Spent, invested, cap and (current cycle) forecast for `count` (1–12, default 6) cycles ending at `cycle`, oldest first |
| GET | `/insights/weekdays?cycle=` | Average day-to-day spend per weekday over the cycle and the two before it, up to today |
| GET / PATCH | `/settings` | Cycle start day, auto-lock, etc. |
| GET | `/export.csv` | Full CSV export |

- All inputs/outputs validated with shared Zod schemas.
- Responses are small JSON; aggregation happens in D1.
- Structured error format; request IDs logged for debugging.

---

## 11. Web app

- React Router v8 **SPA mode** → static build served by the Worker (free, cached at the edge).
- Hashed asset filenames with long-lived `Cache-Control`; `index.html` not cached.
- Route-level code splitting; charts are plain SVG with only the d3 modules they need (~30–40 KB total).
- TanStack Query for caching, optimistic updates (instant add/edit/delete with Undo) and background refetch.
- Base UI primitives for accessible dialogs, menus, selects, toggles; Tailwind for styling; Motion for micro-interactions.
- `prefers-reduced-motion` respected globally.
- Keyboard shortcut for quick add.
- Hide-amounts state stored per device.

---

## 12. Android app

- Expo + Expo Router; plain `StyleSheet` styles on the same colour tokens as web (`src/lib/theme.ts`, checked against `tokens.css` by a test — NativeWind was dropped: its stable release needs Tailwind v3 and the tokens are Tailwind v4); Reanimated for micro-interactions.
- Shares `shared`, `api-client` (Hono RPC + TanStack Query) and `charts` packages with web.
- App lock: `expo-local-authentication` (strong biometrics only, i.e. fingerprint) on launch and after `auto_lock_seconds` in the background. "Use PIN" sends the Kharcha PIN to `/auth/pin` with this phone's device token, so it's checked server-side and counts toward the 5-wrong-PINs lockout; it needs a connection.
- Tokens in `expo-secure-store`: the last email, one device token per email (dev and prod can both stay trusted), and the session token.
- `expo-screen-capture` to hide content in recent apps and block screenshots.
- Online-only: network status detection, failed saves keep the form filled with a retry action.
- API URL via `EXPO_PUBLIC_API_URL`.
- `runtimeVersion: { policy: "fingerprint" }` so over-the-air updates only reach compatible native builds.
- Distribution: EAS Build **APK** (`preview` profile, `buildType: apk`) installed directly from the EAS link.

---

## 13. CI/CD (GitHub Actions)

### Secrets (GitHub → repository secrets)
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `EXPO_TOKEN` (and `BACKUP_ENCRYPTION_KEY` once scheduled backups land).
Worker runtime secrets are set once with `wrangler secret put` and never pass through CI.

### `ci-cd.yml` — one workflow, three jobs in a chain
1. **Lint, typecheck, test and build** (every PR and push to `main`): install (cached pnpm) → lint → typecheck → unit tests → build web → bundle size budget
2. **Deploy web app and API** (`main` only): record a D1 restore point → `wrangler d1 migrations apply kharcha --remote` → `wrangler deploy` → smoke test
3. **Deploy Android app** (`main` only, after the API is live, when `apps/mobile`, `packages/*` or the lockfile changed): `expo-doctor` → Expo fingerprint of the native layer
   - **Native layer changed** → `eas build --platform android --profile preview` (new APK; link posted to the run summary)
   - **JS-only change** → `eas update --channel production` (installed app updates over the air on next launch)
4. Manual trigger (`workflow_dispatch`) runs the whole chain and forces a fresh APK build
5. Playwright + axe run locally (`pnpm --filter @kharcha/web e2e`), not in CI
6. Recovery by hand: `wrangler rollback` for code, D1 Time Travel (30 days) for data

### `backup.yml` — weekly schedule + manual (deferred: R2 needs a card on file; until then Time Travel + manual `pnpm kharcha:backup` exports)
1. `wrangler d1 export kharcha --remote` → SQL dump
2. gzip + AES-256-GCM with `BACKUP_ENCRYPTION_KEY` (`pnpm kharcha:backup`)
3. Upload to a private R2 bucket (free tier); an R2 lifecycle rule expires backups after 84 days (≈ the last 12)
4. Restore check: `pnpm kharcha:backup --check <file>` loads it into a throwaway local D1. Runbook: `docs/deploy.md`

### `maintenance` — Worker Cron Trigger (daily)
- Purge soft-deleted transactions older than 30 days, expired sessions and challenges, and old auth-attempt counters. Small batched deletes (500 rows, at most 20 batches per table per run) to stay under the free CPU limit. Runs at 21:30 UTC (03:00 IST), `apps/api/src/maintenance.ts`.

### Repo hygiene
- Branch protection on `main` (CI must pass)
- Dependency updates by hand (`pnpm update -r --latest`), no update bot
- Conventional commits; changelog generated from commits

---

## 14. Free-tier budget

| Service | Free allowance | Kharcha usage |
|---|---|---|
| Workers requests | 100,000 / day | API calls only — a few hundred per day |
| Workers CPU | 10 ms / request | Auth uses HMAC/AES (sub-ms); queries are I/O (not counted) |
| Static assets | Free, unlimited | Entire web app |
| D1 | Free tier read/write/storage allowances | Single user; indexed queries keep row reads low |
| R2 | Free tier storage | Weekly encrypted backups (few MB) |
| EAS Build | Monthly free build quota | APK only when native code changes |
| EAS Update | 1,000 monthly active users on free plan | 1–2 devices |
| Domain | Not required | `workers.dev` subdomain |

Rules that keep it free:
- No SSR, no polling (refetch on focus/action only)
- No heavy crypto (no scrypt/bcrypt/argon2) in Workers
- Aggregations in SQL with indexes; paginate lists
- Charts are hand-drawn SVG on small d3 modules (no chart library)

---

## 15. Backups and recovery

- **Time Travel:** D1 point-in-time restore; a restore point is recorded before every migration.
- **Weekly encrypted export** to R2 (see `backup.yml`).
- **CSV export** available in-app anytime.
- **Worker rollback** to any previous version via Wrangler.

---

## 16. Testing strategy

| Level | Tooling | Focus |
|---|---|---|
| Unit | Vitest | Cycle math, forecast, money formatting, Zod schemas, chart layouts |
| API | Vitest + Workers pool + local D1 | Auth flows, lockouts, user scoping (dev can never read prod), budgets effective-dating |
| Web E2E | Playwright | Sign-in, add/edit/undo, budgets, export |
| Accessibility | axe (in Playwright) | Every main screen, run in CI |
| Mobile | Typecheck, expo-doctor, manual QA on device | Biometric lock, secure storage, OTA updates |

---

## 17. Build order

1. **Scaffold** — monorepo, tooling, shared config, CI pipeline skeleton
2. **Database** — Drizzle schema, migrations, local D1, default categories, dev seed + reset
3. **Auth** — TOTP + PIN + devices + sessions, CLI user creation, lockouts, tests
4. **Core API** — transactions, categories, budgets, settings, summary, CSV export
5. **Web app** — sign-in, overview, add/edit, transactions list, budgets, settings
6. **Deploy pipeline** — migrations + single-Worker deploy + rollback + backups
7. **Android app** — sign-in, fingerprint lock, overview, add, budgets, settings
8. **Android pipeline** — EAS build/update split by fingerprint
9. **Hardening** — performance pass, accessibility audit, empty states, error handling
10. **Later phases** — Insights, AI entry, investments