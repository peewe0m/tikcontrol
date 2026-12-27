# Phase 10 · Commercial management

## Branch sales

Use My workspace → Branch sales. Add a branch and select it before saving. Each customer sees only their organization's records. The Phase 9 read-only connector is sufficient.

1. Pair the appropriate router. Give each router a distinct, stable identity. Read JuanFi counters and choose one vendo or all vendos on the router.
2. Confirm the destination branch before uploading. This saves router and device labels, dates and amounts. The daily total replaces an earlier reading for the same source and day. Lower readings, stale changes and assigning a saved device-day to another branch are rejected. Review counter resets manually.
3. To import Phase 9 voucher receipts and cash counts, use the same browser, signed-in account and router identity that recorded them. Choose a date range of up to 366 days and click Import receipts and cash for range. The import covers the entire router, even if the counter picker shows one vendo. Do not assign router-wide cash to a single branch if the cash spans multiple branches. Each submission accepts up to 200 rows. The database keeps each voucher receipt once per organization. The import never sends voucher codes.
4. Select a branch or All branches. Expand daily records for the breakdown. Averages cover days with a saved JuanFi reading only. Missing days are unknown. Partial-day snapshots can understate revenue. Save a closing reading before the router rolls over. Import requires manual confirmation and cannot reconstruct prior days from weekly or monthly aggregates.

## Customer terms and revenue

In Master admin, approve the customer and generate a key for 30, 90 or 365 days, or lifetime. The clock starts at activation. Pre-existing lifetime customers keep their access. Record payment logs an already received license payment. Renew records a new receipt and extends a timed subscription together. Use only one action per receipt. Renewal extends from the later of the old expiry and now. Expired users can sign in to check for renewal. Existing data is retained.

Monthly revenue groups license receipts by Philippine calendar month and verification method. Branch sales are excluded. Manual entries are operator attestations. Check customer identity and amount independently. Payments are gross receipts without automated refund reconciliation.

## Optional GCash verification

A merchant that already accepts GCash through PayMongo can configure PAYMONGO_SECRET_KEY server-side via a secret store or untracked .env, then restart the API. Never expose the key to the browser. The option stays disabled without a live key. Use the provider's pay_ payment ID and amount after confirming the intended customer. The API retrieves the merchant payment and checks the identifier, live mode, paid status, GCash source, currency, amount and refund fields. An unavailable or mismatched response blocks recording. This does not create a payment, authorize a debit, poll for later refunds or automatically bill a renewal. Live merchant verification still requires a provider test.

## PostgreSQL backups

Run npm run migrate and docker compose up -d --wait on other installations. The backups service creates a custom-format dump on startup, checks it with pg_restore and repeats every 24 hours while running. It retries failures after ten minutes. Completed dumps older than about 30 days are pruned after a successful backup. Check docker compose logs backups periodically.

To create an extra backup and list archives, run

```sh
docker compose exec -T backups sh /backup.sh once
docker compose exec -T backups ls -l /archives
```

The archives volume is local to Docker. Copies contain sensitive account, session and business records. Restrict access, export encrypted copies to independent storage and never commit the files. Removing volumes also removes backups. To verify an archive, replace the filename below and use a new, empty verification database on an isolated server. Avoid restoring over a live database.

```sh
docker compose exec -T backups createdb tikcontrol_verify
docker compose exec -T backups pg_restore --exit-on-error --no-owner --dbname=tikcontrol_verify /archives/FILENAME.dump
docker compose exec -T backups psql -d tikcontrol_verify -c "\\dt"
```

Check the expected tables and reconcile receipt totals before recovery. Invalidate restored sessions before allowing sign-ins. The database archive excludes local voucher sheets, browser-only drafts, router backups and secrets from the runtime environment.
