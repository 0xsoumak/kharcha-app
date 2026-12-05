# Deploy and backups

One Cloudflare Worker (`kharcha`) serves the API and the web build, on `workers.dev`.
[`ci-cd.yml`](../.github/workflows/ci-cd.yml) checks every PR, and deploys on every merge to `main`.

Scheduled backups to R2 are **deferred** (R2 needs a card on file). Until then: D1 Time Travel
(30 days) plus manual encrypted exports, below.

## One-time setup

Run from the repo root, signed in to Wrangler (`pnpm --filter @kharcha/api exec wrangler login`).

1. **Push the repo to GitHub** and protect `main` (CI must pass).
2. **Cloudflare API token** (dash → My Profile → API Tokens → Create custom token), account-scoped:
   - Workers Scripts: Edit
   - D1: Edit
3. **Repository secrets** (repo → Settings → Secrets and variables → Actions):
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **First deploy**: merge to `main` (CI/CD migrates the database and deploys).
5. **Secrets** (once). Writes `apps/api/.dev.vars` and sets the same values on the Worker, so
   `pnpm dev`, the CLI and production agree. Keep a copy of `.dev.vars` in your password manager.
   ```sh
   pnpm kharcha:secrets
   ```
6. **Users**:
   ```sh
   pnpm kharcha:create-user --email you@example.com --env prod
   pnpm kharcha:seed-dev
   pnpm kharcha:create-user --email test@kharcha.app --env dev
   ```

## One database

There's no local database: `pnpm dev` and every `kharcha:*` command use the deployed D1
(`remote = true` in `apps/api/wrangler.toml`). Sign in locally with the dev user to test; the
real user's data is in the same database, so take care with anything that writes. A schema
change is live as soon as you run `pnpm db:migrate`. The e2e tests still use their own throwaway
database (`apps/web/e2e/server.ts`).

## What a deploy does

Lint → typecheck → tests → build web → record a restore point in the run summary →
`wrangler d1 migrations apply --remote` → `wrangler deploy` → smoke test (`/api/health` and `/`).
Nothing is rolled back automatically, so keep migrations backward-compatible (add, don't rename
or drop in the same deploy). Playwright + axe run locally: `pnpm --filter @kharcha/web e2e`.

## Android app

The **Deploy Android app** job in [`ci-cd.yml`](../.github/workflows/ci-cd.yml) runs on pushes to
`main` that touch `apps/mobile`, `packages/*` or the lockfile, once the web app and API are live.
It hashes the native layer (Expo fingerprint = the app's runtime
version). If a finished `preview` APK with that hash exists, the JS goes out as an over-the-air
update on the `production` channel; otherwise EAS builds a new APK and the run summary links it.
Run the workflow by hand (Actions → CI/CD → Run workflow) to force a new APK; that also redeploys
the web app, which is harmless.

One-time setup:

1. Sign in to Expo and create the project: `cd apps/mobile && npx eas-cli login && npx eas-cli init`.
   Paste the printed project ID into `EAS_PROJECT_ID` in `apps/mobile/app.config.ts` and commit.
2. Create an access token (expo.dev → Account settings → Access tokens) and add it as the
   repository secret `EXPO_TOKEN`.
3. The first run builds the APK (no build has this fingerprint yet). Install it from the link,
   then merge a JS-only change and check that the app picks it up: updates download on launch and
   apply on the next launch.

Builds point at `https://kharcha.soumak.workers.dev` (`eas.json` and the update step).

## Recovery

- **Bad code**: `pnpm --filter @kharcha/api exec wrangler rollback` (or redeploy an older commit).
- **Bad migration or data**: restore D1 to the time in the deploy's run summary (last 30 days):
  ```sh
  pnpm --filter @kharcha/api exec wrangler d1 time-travel restore kharcha --timestamp=<time>
  ```
- **Older than 30 days, or D1 itself is gone**: use a manual backup (keep the `.khb` files
  anywhere; they're encrypted). Make one now and then:
  ```sh
  export BACKUP_ENCRYPTION_KEY=...                      # once: pnpm kharcha:backup --new-key, keep it safe
  pnpm --filter @kharcha/api exec wrangler d1 export kharcha --remote --output "$PWD/kharcha.sql"
  pnpm kharcha:backup --encrypt kharcha.sql --out kharcha-$(date +%F).sql.khb && rm kharcha.sql
  ```
  Restore:
  ```sh
  pnpm kharcha:backup --check backup.khb                # loads it into a throwaway local D1, counts rows
  pnpm kharcha:backup --decrypt backup.khb --out restore.sql
  ```
  `restore.sql` creates every table, then the indexes, then the rows, so it imports into an
  **empty** D1 (`wrangler d1 execute <db> --remote --file restore.sql`), for example a new database
  you then point `database_id` at. Delete `restore.sql` when you're done; it's plain text.

The backup file is gzip + AES-256-GCM (`scripts/lib/backup-crypto.ts`): a wrong key or a damaged
file fails loudly instead of restoring garbage.
