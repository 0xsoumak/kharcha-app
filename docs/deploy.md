# Deploy and backups

One Cloudflare Worker (`kharcha`) serves the API and the web build, on `workers.dev`.
Workflows: [`deploy-web-api.yml`](../.github/workflows/deploy-web-api.yml) on every merge to
`main`, and [`backup.yml`](../.github/workflows/backup.yml) weekly (Sundays 03:30 IST) or by hand.

## One-time setup

Run from the repo root, signed in to Wrangler (`pnpm --filter @kharcha/api exec wrangler login`).

1. **Push the repo to GitHub** and protect `main` (CI must pass).
2. **Cloudflare API token** (dash → My Profile → API Tokens → Create custom token), account-scoped:
   - Workers Scripts: Edit
   - D1: Edit
   - Workers R2 Storage: Edit
3. **Backup bucket and key**
   ```sh
   pnpm --filter @kharcha/api exec wrangler r2 bucket create kharcha-backups
   pnpm --filter @kharcha/api exec wrangler r2 bucket lifecycle add kharcha-backups expire-after-84-days --expire-days 84 --force
   pnpm kharcha:backup --new-key   # save it in your password manager too
   ```
   The bucket is private by default (no public access, no custom domain). Without the key the backups
   can't be read.
4. **GitHub environment `production`** (repo → Settings → Environments) with secrets
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `BACKUP_ENCRYPTION_KEY`.
5. **First deploy**: run "Deploy web + API" from the Actions tab (or merge to `main`).
6. **Worker secrets** (once, after the Worker exists). Save the printed values; the CLI needs them:
   ```sh
   pnpm kharcha:secrets --remote
   ```
7. **Users** against the remote D1, with those three secrets in the environment
   (`PIN_PEPPER`, `TOTP_ENC_KEY`, `TOKEN_HMAC_KEY`):
   ```sh
   pnpm kharcha:create-user --email you@example.com --env prod --remote
   pnpm kharcha:seed-dev --remote
   pnpm kharcha:create-user --email dev@kharcha.local --env dev --remote
   ```
8. **Backups**: run "Backup D1" by hand once, then prove it restores (below).

## What a deploy does

CI (lint, types, tests, Playwright + axe) → note a D1 Time Travel restore point in the run summary →
`wrangler d1 migrations apply --remote` → build web → `wrangler deploy` → check `/api/health` and `/`.
If the smoke test fails after the new version went live, the Worker is rolled back to the previous
version automatically. **The database is not rolled back automatically**, so keep migrations
backward-compatible (add, don't rename or drop in the same deploy).

## Recovery

- **Bad code**: `pnpm --filter @kharcha/api exec wrangler rollback` (or redeploy an older commit).
- **Bad migration or data**: restore D1 to the time in the deploy's run summary (last 30 days):
  ```sh
  pnpm --filter @kharcha/api exec wrangler d1 time-travel restore kharcha --timestamp=<time>
  ```
- **Older than 30 days, or D1 itself is gone**: use a weekly backup.
  ```sh
  pnpm --filter @kharcha/api exec wrangler r2 object get kharcha-backups/<name>.sql.khb --remote --file backup.khb
  export BACKUP_ENCRYPTION_KEY=...
  pnpm kharcha:backup --check backup.khb                # loads it into a throwaway local D1, counts rows
  pnpm kharcha:backup --decrypt backup.khb --out restore.sql
  ```
  `restore.sql` creates every table, then the indexes, then the rows, so it imports into an
  **empty** D1 (`wrangler d1 execute <db> --remote --file restore.sql`), for example a new database
  you then point `database_id` at. Delete `restore.sql` when you're done; it's plain text.

The backup file is gzip + AES-256-GCM (`scripts/lib/backup-crypto.ts`): a wrong key or a damaged
file fails loudly instead of restoring garbage.
