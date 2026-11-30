# Deploy and backups

One Cloudflare Worker (`kharcha`) serves the API and the web build, on `workers.dev`.
[`deploy-web-api.yml`](../.github/workflows/deploy-web-api.yml) deploys on every merge to `main`.

Scheduled backups to R2 are **deferred** (R2 needs a card on file). Until then: D1 Time Travel
(30 days) plus manual encrypted exports, below.

## One-time setup

Run from the repo root, signed in to Wrangler (`pnpm --filter @kharcha/api exec wrangler login`).

1. **Push the repo to GitHub** and protect `main` (CI must pass).
2. **Cloudflare API token** (dash → My Profile → API Tokens → Create custom token), account-scoped:
   - Workers Scripts: Edit
   - D1: Edit
3. **GitHub environment `production`** (repo → Settings → Environments) with secrets
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **First deploy**: run "Deploy web + API" from the Actions tab (or merge to `main`).
5. **Worker secrets** (once, after the Worker exists). Save the printed values; the CLI needs them:
   ```sh
   pnpm kharcha:secrets --remote
   ```
6. **Users** against the remote D1, with those three secrets in the environment
   (`PIN_PEPPER`, `TOTP_ENC_KEY`, `TOKEN_HMAC_KEY`):
   ```sh
   pnpm kharcha:create-user --email you@example.com --env prod --remote
   pnpm kharcha:seed-dev --remote
   pnpm kharcha:create-user --email dev@kharcha.local --env dev --remote
   ```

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
