# NEHEMIAH ERP encrypted backup and restore

The repository is public. Backups are therefore **encrypted before they are uploaded as GitHub Actions artifacts**. Never upload a plaintext database dump or document archive to this repository.

## Free setup (one-time)

Add these repository Actions secrets under **Settings → Secrets and variables → Actions**. Do not paste any secret values into chat or commit them.

| Secret | Purpose |
|---|---|
| `SUPABASE_DB_URL` | Production PostgreSQL connection string (prefer the Supabase Session Pooler connection string for IPv4 runners) |
| `SUPABASE_URL` | Production project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Production service-role key, used only by the backup workflow to read the private document bucket |
| `BACKUP_ENCRYPTION_PASSPHRASE` | A long, unique passphrase used to encrypt every archive with GPG AES-256 |

The application currently uses the existing private Supabase Storage bucket rather than Cloudflare R2; this avoids adding another provider or paid service. The bucket is private, limited to 50 MiB per file, and protected by tenant/company-scoped read, insert, update and delete policies. The backup runs weekly (Sunday 02:37 UTC) and can also be started manually. It dumps the application `public` and `private` database schemas plus `auth.users` and `auth.identities` data (including password hashes), recursively downloads objects in the private `nehemiah-documents` bucket, writes a SHA-256 manifest, encrypts the archive, verifies that it can be decrypted/listed, then stores only the encrypted artifact for 90 days. The storage backup has a 2 GiB safety cap; exceeding it fails the run rather than silently producing a partial backup.

## Restore test (separate free project required)

Create a separate Supabase Free project for restore drills. It must not be the production project. Add these additional Actions secrets:

| Secret | Purpose |
|---|---|
| `SUPABASE_RESTORE_DB_URL` | PostgreSQL connection string for the dedicated restore-test project |
| `SUPABASE_RESTORE_URL` | Restore-test project URL |
| `SUPABASE_RESTORE_SERVICE_ROLE_KEY` | Restore-test project's service-role key |

Run **Restore NEHEMIAH backup to a separate test project** manually with a backup workflow run ID and the exact confirmation text shown by the workflow. It refuses to proceed if the restore database host equals the production host. It restores database schemas/data and the private document objects to the test project.

A backup is not operational until the required secrets are configured and a scheduled/manual backup run succeeds. A restore is not verified until the separate-project restore workflow succeeds. GPG passphrase loss makes the encrypted backups unrecoverable; keep a secure offline copy of it.


## Authenticated read-only screen test

For a screen-by-screen browser smoke test, add `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` as repository Actions secrets for a dedicated test account that already has an active NEHEMIAH workspace membership. Do not use a personal password in chat. Run **Authenticated NEHEMIAH screen smoke test** manually. It signs in and opens each primary module without creating, editing, approving, or deleting records. The workflow fails if a module shows a visible application error or a browser runtime error.
