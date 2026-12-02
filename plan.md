# Kharcha — Build Plan

Phased checklist derived from [architecture.md](architecture.md). Each phase ends with a **Done when** check that has to pass before moving on.

---

## Phase 0 — Web UI prototype (dummy data)

Finalise the look and UX in the real web app against an in-memory mock API (`apps/web/app/data/`), then swap the mock for the Hono client.

- [x] Minimal workspace: `apps/web` + `packages/shared` (money, dates, cycles, summary math)
- [x] Design tokens: dark only — Charcoal / AMOLED backgrounds, 6 accents, contrast-checked (all ≥ AA)
- [x] Fonts: Bricolage Grotesque (UI) + JetBrains Mono (labels, shortcuts)
- [x] App shell: desktop rail, mobile tab bar, skip link, `N` add / `H` hide-amounts shortcuts, DEV badge
- [x] Overview: cycle switcher, spent hero + pace meter, income / kept / forecast, categories, recent
- [x] Add entry dialog: type, amount, category, method, date, note, Undo toast
- [x] Settings → Appearance: background, accent, hide amounts
- [x] Upgrade to React Router 8
- [x] Edit entry (tap any row) with Delete + Undo
- [x] Activity: search (`/`), filters in URL, grouped by day, optimistic delete + Undo, load more
- [x] Simplified: removed Transfer, refunds and "Cashback & refunds" — Kharcha tracks money in, money out, investing and budgets only
- [x] Activity filters: custom date range (calendar popovers) and minimum amount (₹1k+ … ₹50k+)
- [x] Overview reorder: hero → Recent / Categories / Investing → one collapsible "Charts" section (remembered; closed by default on phones)
- [x] Budgets → Limits: overall cap + per-category, inline edit, effective from current cycle
- [x] Budgets → Categories: add, rename, fixed/flexible, reorder, archive/restore
- [x] Categories screen: emoji per category, Flex/Fixed toggle, drag-to-reorder (dnd-kit, keyboard accessible), archive/restore
- [x] Starting category set (19 spending, 6 income) with emojis
- [x] Overview charts (custom SVG, theme-matched): Pace, Day by day, Weekly rhythm — hover + keyboard + table view
- [x] Overview: "Where it went" donut by category, Day-by-day calendar heatmap
- [x] Animations trimmed to the ones that give feedback (dialogs, toast, type switch, hero count-up + bar)
- [x] Settings: cycle start day, devices + sign out device, change PIN, backup codes, re-link authenticator, Android auto-lock, CSV export, sign out
- [x] Sign-in flow: email → authenticator → PIN, Welcome back (PIN only), backup code + forced re-link, Forgot PIN, lockouts/cooldown (mock auth in `app/data/auth.ts`)
- [x] Overview: "Money in, money out" flow chart (Income → Fixed / Everyday / Kept → categories); category bars share a scale with a budget marker line
- [x] Overview hero: one compact card (spent vs cap + status, meter, left/day, income, kept %, forecast)
- [x] Charts moved to d3 maths (`packages/charts`); ECharts dropped
- [x] Investments: "Invest" entry type with "where" categories; not spending, reduces Kept; Investing card, Invested bucket in money flow, Activity filter/totals
- [ ] Review pass on every screen with the user
- [x] Empty / error / loading states reviewed on every screen (see Phase 10)

---

## Phase 1 — Scaffold

- [x] Init git repo, `.gitignore`, `.editorconfig`, `.nvmrc`
- [x] pnpm workspaces (`pnpm-workspace.yaml`) + Turborepo (`turbo.json`)
- [x] Create empty workspaces: `apps/api`, `apps/web`, `apps/mobile`, `packages/shared`, `packages/api-client`, `packages/charts`, `packages/db`, `packages/config`
- [x] `packages/config`: base tsconfig (strict), ESLint, Prettier, Tailwind preset with design tokens (`tailwind/tokens.css`, Tailwind v4 CSS)
- [x] Vitest set up at the workspace level
- [x] Root scripts: `lint`, `typecheck`, `test`, `build`, `dev`
- [x] `scripts/` folder wired to root `pnpm kharcha:*` commands
- [x] `ci.yml` skeleton: install (cached pnpm) → lint → typecheck → test
- [x] Conventional commits (commitlint + husky `commit-msg` hook, checked in CI on PRs); dependency updates by hand (Dependabot removed)
- [ ] GitHub repo created, branch protection on `main` (CI required)

**Done when:** `pnpm lint && pnpm typecheck && pnpm test` passes locally and in CI on an empty monorepo.

---

## Phase 2 — Shared foundations (`packages/shared`)

- [x] Money helpers: integer paise ↔ display (INR formatting), signed amounts
- [x] Date helpers: `Asia/Kolkata` local dates (`YYYY-MM-DD`), UTC timestamps
- [x] Cycle math: cycle for a date, cycle start/end, days elapsed/total, start day beyond month length → last day of month
- [x] Pace and forecast formulas (fixed spend + flexible run-rate) — `pace.ts`: forecast, steady pace, days left, daily allowance
- [x] Constants: payment methods, transaction types, category kinds/natures
- [x] Default categories list
- [x] Zod schemas for all API inputs/outputs (auth, transactions, categories, budgets, settings, summary) + structured error shape; entity types inferred from schemas, summary interfaces checked against them at compile time
- [x] Unit tests: cycle edge cases (31st, Feb, leap year, year rollover), forecast, money formatting, schemas

**Done when:** cycle math and schemas are covered by unit tests and imported cleanly by another workspace.

---

## Phase 3 — Database (`packages/db`)

- [x] Drizzle schema — identity: `users`, `devices`, `sessions`, `backup_codes`, `auth_attempts`
- [x] Drizzle schema — `settings`
- [x] Drizzle schema — money: `categories`, `transactions`, `budgets` (CHECK constraints mirror the Zod rules)
- [x] `user_id` on every table (except `auth_attempts`, keyed by `pin:<user>`/`ip:<ip>`); category and device references are composite `(user_id, id)` foreign keys, so rows can't point at another user's data
- [x] Indexes (transactions by date with partial `deleted_at IS NULL`, by category, budgets effective-dating, token hashes)
- [x] Generate first migration; apply to Wrangler local D1
- [x] Create remote D1 database `kharcha` (free tier) and bind in `wrangler.toml` (binding `DB`)
- [x] Dev seed: ≈3 cycles of realistic data — budgets under/near/over limit, mixed payment methods, no-spend days
- [x] `pnpm kharcha:seed-dev [--reset]` — wipes and re-seeds **only** the dev user
- [x] CI step: check Drizzle migrations are in sync with schema (`pnpm db:check`)

**Done when:** local D1 has both users with migrations applied, and dev seed reset leaves prod rows untouched.

---

## Phase 4 — Auth

### Crypto and primitives
- [x] PIN hash: `HMAC-SHA256(PIN_PEPPER, user_id ‖ pin)` + constant-time compare
- [x] TOTP (RFC 6238: 6 digits, 30 s, SHA-1, ±1 step) with replay protection via `totp_last_step`
- [x] TOTP secret encryption with AES-GCM (`TOTP_ENC_KEY`)
- [x] Random 32-byte device/session tokens, stored as `HMAC(TOKEN_HMAC_KEY, token)`
- [x] Backup codes: generate 8, store hashed, single-use

### API endpoints
- [x] `POST /auth/start` → `totp` or `pin` (no email enumeration)
- [x] `POST /auth/totp` → short-lived challenge
- [x] `POST /auth/backup-code` → challenge + forces authenticator re-link
- [x] `POST /auth/pin` → session (+ device token for new device)
- [x] `POST /auth/logout`, `GET /auth/me`
- [x] `GET/DELETE /devices`, `/devices/:id` (revoke kills sessions)
- [x] `POST /security/pin`, `/security/backup-codes`, `/security/totp/relink`

### Sessions and protection
- [x] Web: cookies `HttpOnly; Secure; SameSite=Strict; Path=/api`, 30 min idle / 12 h absolute
- [x] Android: bearer tokens, 30-day sessions
- [x] Device trust: 180 days, refreshed on use
- [x] CSRF: require `X-Kharcha: 1` on mutating requests
- [x] Lockouts: 5 wrong PINs → device untrusted; 5 wrong TOTP in 15 min → 15 min cooldown
- [x] Per-IP throttling on auth endpoints (`auth_attempts`)
- [x] Auth middleware that scopes every request to `user_id`

### CLI
- [x] `pnpm kharcha:create-user --email … --env prod|dev` — set PIN, show TOTP QR, confirm code, print backup codes
- [x] CLI reset for "lost everything"
- [x] `pnpm kharcha:secrets` — writes `apps/api/.dev.vars` and sets the same values on the Worker
- [x] Run `pnpm kharcha:secrets` once after the first deploy (one database: `pnpm dev` uses the remote D1)
- [x] Create the prod user locally (`pnpm kharcha:create-user --email … --env prod`)

### Tests
- [x] All flows: new device, trusted device, forgot PIN, lost authenticator
- [x] Lockouts, throttling, TOTP replay, device revocation
- [x] CPU check: auth requests stay well under 10 ms

**Done when:** both users can sign in end-to-end against local D1 and all auth tests pass.

> Tests run in Node against the real migrations on `node:sqlite` (`apps/api/src/test/d1-sqlite.ts`), not the Workers Vitest pool: `@cloudflare/vitest-pool-workers` only supports Vitest 4. The flow was also checked by hand in `wrangler dev` against local D1.

---

## Phase 5 — Core API

- [x] Hono app structure, `/api` base, structured errors, request IDs (done in Phase 4)
- [x] `GET /api/health`
- [x] Transactions: list (filters: cycle or custom date range, type, category, method, min amount, search; cursor pagination), create, edit, soft delete, restore
- [x] Categories: list, create, edit, archive (never delete if used)
- [x] Budgets: `GET /budgets?cycle=` (effective-dated lookup), `PUT /budgets` (new row, history untouched)
- [x] Summary: spent, income, kept, per-category vs budget, pace, forecast, running daily total — all SQL aggregates
- [x] Settings: get/patch (cycle start day, auto-lock, hide amounts default)
- [x] `GET /export.csv`
- [x] Rules enforced: amounts > 0, category required and of the matching kind
- [x] Daily Cron Trigger: purge soft-deleted (>30 days), expired sessions, old auth counters (batched)
- [x] `packages/api-client`: Hono RPC client (`hc`) + TanStack Query hooks
- [x] API tests: user scoping (dev can never read prod), budget effective-dating, summary math, pagination, CSV

**Done when:** every endpoint is covered by tests against local D1 and types flow to `api-client` without codegen.

> Same test setup as Phase 4 (real migrations on `node:sqlite`). The summary test checks the SQL-aggregated `/summary` against `computeSummary` on the full dev seed for four cycles; both now share `buildSummary` in `@kharcha/shared`. The window-function limit lookup and row-value cursor were also run against Wrangler local D1, and the cron handler via `wrangler dev --test-scheduled`. Extra endpoints beyond the table: `PUT /categories/order` and `DELETE /categories/:id` (unused categories only). `/insights/cycles` and `/insights/weekdays` (Overview history and weekday charts) were added in Phase 6.


---

## Phase 6 — Web app

### Setup
- [x] React Router v8 SPA mode + Vite, served by the Worker as static assets (`run_worker_first: ["/api/*"]`, SPA fallback)
- [x] Tailwind (shared preset) + Base UI + Motion
- [x] TanStack Query provider, global error/retry handling
- [x] `prefers-reduced-motion` respected globally
- [x] Hashed assets with long cache, `index.html` not cached
- [x] Mock API removed: screens use `@kharcha/api-client` (`app/lib/api.ts`, `app/data/hooks.ts`)
- [x] `/insights/cycles` and `/insights/weekdays` endpoints (maths in `@kharcha/shared` `insights.ts`)

### Screens
- [x] Sign-in: email → authenticator code → PIN; "Welcome back" PIN-only on trusted device
- [x] Overview: cycle summary, pace, forecast, category bars
- [x] Add/edit entry (expense, income, investment) + quick-add keyboard shortcut
- [x] Transactions list with filters, search, pagination, optimistic delete + Undo
- [x] Budgets: overall cap + per-category soft limits
- [x] Categories management (edit, reorder, archive)
- [x] Settings: cycle start day, auto-lock, devices list + revoke, change PIN, backup codes, re-link authenticator, CSV export
- [x] Hide-amounts toggle (stored per device; new devices start from the account's "Hide amounts on new devices")
- [x] DEV badge when signed in as dev user

### Charts
- [x] `packages/charts`: pure d3 layouts (pace, weekday, donut, heatmap, money flow) — no DOM, shared with Android
- [x] Unit tests for the chart layouts (Vitest)
- [ ] Charts usable at phone width and by touch (tap selects; tap elsewhere clears), checked on a real phone

### Tests
- [x] Playwright: sign-in, add/edit/undo, budgets, export
- [x] axe checks on every main screen
- [x] Add web build + Playwright + axe to `ci.yml`

**Done when:** full web flow works locally against the Worker, Playwright + axe pass in CI.

> Local dev: `pnpm dev` runs Vite (proxying `/api` to `wrangler dev` on :8787) and the Worker side by side; `pnpm preview` builds the web app and serves everything from the Worker. E2E (`pnpm --filter @kharcha/web e2e`) builds a throwaway D1 in `apps/web/.e2e` with its own secrets and two test users (`e2e/fixtures.ts`, known authenticator secrets so tests make real codes), so it never touches your local database. Session handling: the session lives in HttpOnly cookies, so the shell's loader asks `/auth/me`; any 401 with reason `expired`/`untrusted` from the query cache ends the session once and returns to sign-in. The browser remembers only the last email (for "Welcome back"). "Describe it" still parses on-device with `parseEntryText`.

---

## Phase 7 — Web + API deploy pipeline

- [x] Repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
- [x] `ci-cd.yml`: one job — lint, typecheck, test; on `main` also migrate + deploy
- [x] Record D1 Time Travel restore point before migrations (in the run summary)
- [x] `wrangler d1 migrations apply kharcha --remote`
- [x] Build web → `wrangler deploy` (single Worker)
- [x] Post-deploy smoke test on `/api/health` (and `/`)
- Dropped: auto `wrangler rollback` — roll back by hand (`docs/deploy.md`); migrations stay backward-compatible
- [x] `pnpm kharcha:backup`: encrypt (AES-256-GCM) / decrypt / `--check` restore into a throwaway local D1 (verified on a local export)
- [x] Create prod user via CLI against remote D1; seed dev user remotely
- [x] First live run: a merge to `main` deploys; runbook in `docs/deploy.md`
- Deferred (R2 needs a card): private R2 bucket + `backup.yml` weekly export → encrypt → upload. Until then, Time Travel (30 days) + manual `kharcha:backup` exports.

**Done when:** a merge to `main` deploys to `workers.dev` and prod sign-in works.

---

## Phase 8 — Android app

### Setup
- [x] Expo SDK 58 + Expo Router, Reanimated; styles are plain `StyleSheet` on `src/lib/theme.ts` (same tokens as `tokens.css`, checked by a test) instead of NativeWind
- [x] Wire `shared`, `api-client`, `charts` packages (Metro monorepo config forces one React / React Query)
- [x] One React for the whole repo: web and `api-client` moved to 19.3.0 (Expo SDK 58's pin)
- [x] `EXPO_PUBLIC_API_URL`, `runtimeVersion: { policy: "fingerprint" }`
- [x] Bearer token auth; tokens in `expo-secure-store`

### Security
- [x] App lock with `expo-local-authentication` on launch and after `auto_lock_seconds` in background
- [x] "Use PIN" fallback (checked by the API, counts toward the lockout)
- [x] `expo-screen-capture`: hide in recents, block screenshots

### Screens
- [x] Sign-in (email → authenticator → PIN), Welcome back, Forgot PIN, backup code + re-link
- [x] Overview with charts: Pace, Where it went, Weekly rhythm (`react-native-svg` drawing `@kharcha/charts` layouts; tap/drag to read, TalkBack "adjustable" + spoken readout)
- [x] Add/edit entry (incl. "Describe it", delete + Undo)
- [x] Transactions list (Activity: search, type + range filters, totals, infinite scroll)
- [x] Budgets (overall cap + category limits; categories are managed on the web)
- [x] Settings (appearance, cycle start day, devices, PIN, backup codes, re-link, app lock, CSV export, sign out)
- [x] DEV badge

### Online-only handling
- [x] Network status detection (NetInfo → offline banner; queries pause, saves fail fast)
- [x] Failed saves keep the form filled with a retry action

### Checks
- [x] Typecheck + `expo-doctor` added to `ci-cd.yml`
- [x] Android bundle builds (`expo export --platform android`) with a single React in it
- [ ] Manual QA on device: biometric lock, secure storage, screenshot blocking

> Run it on the phone with Expo Go: copy `apps/mobile/.env.example` to `.env.local`, set `EXPO_PUBLIC_API_URL`, then `pnpm --filter @kharcha/mobile dev` and scan the QR code. On Windows start it from an upper-case `D:\…` path (PowerShell): from a lower-case `d:` shell Metro fails with `d:\D:\…` paths. Not on mobile (web only): category management, money-flow / history / heatmap charts, custom date ranges in Activity.

**Done when:** a preview APK installed on the phone can sign in, add entries and lock/unlock with fingerprint.

---

## Phase 9 — Android pipeline

- [x] `eas init` and paste the project ID into `apps/mobile/app.config.ts` (`EAS_PROJECT_ID`)
- [ ] `EXPO_TOKEN` repository secret
- [x] EAS `preview` profile with `buildType: apk` (`apps/mobile/eas.json`, channel `production`); `expo-updates` added
- [x] `deploy-android.yml` on push to `main` (paths: `apps/mobile`, `packages/*`); lints, typechecks and tests first
- [x] Compute Expo fingerprint
- [x] Native change → `eas build --platform android --profile preview`, APK link in run summary
- [x] JS-only change → `eas update --channel production`
- [x] `workflow_dispatch` to force a fresh APK build
- [ ] Verify an OTA update reaches the installed app

**Done when:** a JS-only change reaches the phone via OTA, and a native change produces a new APK link.

---

## Phase 10 — Hardening

- [x] Performance: bundle size check, lazy routes, D1 query plans use indexes, Worker CPU per request
- [x] Accessibility, automated: axe on every web screen (Playwright), roles/labels on every Android pressable, token contrast test
- [ ] Accessibility, by hand: keyboard + screen reader on web, TalkBack on the phone
- [x] Empty states for every screen (new prod user with no data)
- [x] Error states: offline, server errors, expired sessions, lockouts
- [x] Free-tier review against the budget table (no polling, no SSR, requests/day)
- [x] Security review: user scoping, token handling, CSRF, rate limits, secrets
- [x] Changelog generation from conventional commits (`pnpm kharcha:changelog`)

**Done when:** v1 is in daily use on web and Android with no known blocking issues.

> Review notes. **Bundle:** routes were already split; `@kharcha/shared` is now `sideEffects: false`, which dropped Zod from the client (≈ 380 → 350 kB gzip). `pnpm --filter @kharcha/web size` fails CI over 400 kB total or 100 kB per chunk. The rest is React, React Query, Motion and Base UI. **Queries:** every distinct read in the API tests was run through `EXPLAIN QUERY PLAN`; transactions always use `transactions_user_date` or `transactions_user_category_date`; only `budgets` is scanned (its unique indexes are partial, the table is a few rows per limit change). **Errors:** a shared `LoadError` with Try again on Overview (cycle, past cycles, weekly rhythm), Activity, Budgets and the devices list; Android's weekly rhythm too. Chart layouts are tested with zero data. **Security:** every route sits behind `requireAuth` and filters by `user_id`; the web build now sends a Content-Security-Policy (`scripts/csp.mjs` hashes React Router's inline bootstrap scripts, nothing from other origins). **Free tier:** no polling (refetch on focus after 30 s), session writes at most on idle refresh / hourly device refresh, daily cron batched.

---

## Later phases (post-v1)

- [ ] Insights page — cycle-over-cycle, daily rhythm, weekdays, payment methods
- [x] "Describe it" mode in the Add dialog: text → draft → the normal form pre-filled for review (never saves unseen; unknown fields left empty and flagged). Rule-based `parseEntryText` in `@kharcha/shared` behind mock `parseEntry` (`POST /entries/parse`)
- [x] AI entry backend: `/entries/parse` on Workers AI (Gemma 4 26B-A4B, JSON schema, thinking off, 8 s timeout), merged with and falling back to `parseEntryText`; offline the client parses on-device; store `source: ai` + `raw_input` on save
- [ ] Unit tests for `parseEntryText`
- [ ] Receipt / screenshot parsing
- [ ] Offline-first mobile
