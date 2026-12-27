# TikControl • Field verification and setup

Keep the existing Windows workflow. No Ubuntu installation is required. The development preview is private testing infrastructure. Do not put merchant secrets, router write permissions or production voucher stock into the preview.

For a local update, preserve a verified database backup, then run npm ci, npm run migrate and npm run build from the project root with Node 24 or newer. Restart the services together. Migrations 0008 and 0009 add assignments and checkout reservations. Keep all key material outside Git and the public web directory.

## Windows • read-only tests

Save TikControl-Checks.cjs in Downloads. The connector downloaded from the dashboard is named TikControl.cjs instead. Stop an older connector before starting a new pair. The following commands are independent. Run one at a time.

```powershell
node "$HOME\Downloads\TikControl-Checks.cjs" --check
node "$HOME\Downloads\TikControl-Checks.cjs" --lab
node "$HOME\Downloads\TikControl-Checks.cjs" --endurance 60
node "$HOME\Downloads\TikControl-Checks.cjs" --acceptance
```

- Use an isolated vendo with no other sales. For a ₱5 coin enter 500 centavos. Have an unused test voucher, its full batch UUID from the issue plan, and its one-based index. The lab check compares the selected daily counter and voucher usage before and after you insert the coin and redeem the voucher on a spare client. It never requests a voucher password. Repeat separately to test quota enforcement and login after expiry. A counter delta alone cannot establish which physical coin caused the increase.
- Endurance accepts 1 to 10080 minutes. Disable sleep for the test. Run 1440 for a day. Inspect the JSONL file in the Windows user profile for failed samples and missing minutes. A stopped run is incomplete. Test restart and fresh pairing separately.
- Acceptance records automated checks and your manual findings separately. Leave untested items skipped. Share only the redacted results, never router backups, passwords or a merchant secret.

## Physical recovery and rollback

Use a compatible isolated spare with the same RouterOS build and a separate console. Preserve its state first. Verify the saved encrypted backup against the local operator log with Get-FileHash. Keep the original passphrase separately. Isolate all production links before restoring with WinBox. Restoring replaces the target configuration and can reboot the device. Check identity, interfaces, bridges, addressing, DHCP, firewall order, hotspot, scripts and portal files. Check services and compare WinBox readings.

Test an unused profile with the normal operator and approve reversal only after inspecting the exact diff. To compare a saved configuration baseline after rollback or restore, use the downloaded operator with read-only credentials.

```powershell
node "$HOME\Downloads\TikControl-Operator.cjs" --verify-restored "$HOME\Downloads\profile-plan.json"
```

Use the actual original plan filename. This compares only the resource set for that plan. It does not apply a recipe or prove a complete router restore. Do not replay an interrupted write. Inspect --history and WinBox first.

## Employees

An employee registers and receives master approval. The licensed business owner opens My account, or the master opens the personal workspace account panel. Create a branch in Branch sales first. Under Employee access select the branch, approved email and role. Confirm the change. Employee assignments do not give access to the owner's router, credentials or configuration.

Staff see the current Manila-day JuanFi counter. Managers also see daily cash, vouchers, separate coin feed amounts and expenses. Both roles are read-only. Shared branches appear on the activation screen or under My account. Employees do not need a separate license for this limited view. Owner revocation takes effect on the next request. The page refreshes every 30 seconds.

## Transaction replay

Start with the private worker map in phase11-operations.md. Add TRANSACTIONS_FILE per mapped router with an absolute local path to a UTF-8 JSON Lines file. Use a trusted exporter that provides a stable event ID per device. One example line follows.

```json
{"identity":"RB4011","device":"One","id":"sale_10452","occurredAt":1798329600000,"cents":500}
```

The timestamp is Unix milliseconds. Device and ID accept letters, digits, hyphens and underscores, up to 64 characters. Keep the combined reference within 160 characters. Publish bounded files by atomic replacement. Keep the source archive until reconciliation. Each polling cycle replays the file in batches of 200. A changed amount or timestamp for an existing key stops that import. Investigate worker errors before retrying. Use separate unique router identities. V1 snapshots cannot reconstruct individual sales. A native exporter for your firmware has not been verified. Do not add these totals to daily counters.

## Portal Studio • guarded deployment

Use trusted originals. Download and reselect the original backup for verification. Export a deployment plan for login.html or status.html. On a trusted computer with the repository and installed dependencies set PORTAL_HOST to the private router IPv4, PORTAL_USER to the authorized SFTP account, PORTAL_KEY_FILE to the private key path and PORTAL_HOST_SHA256 to the independently verified lowercase 64-character hex SSH host key fingerprint. Use a private management network. Do not enable public SSH.

```powershell
node scripts/portal.mjs apply "$HOME\Downloads\login.html.plan.json" "$HOME\Downloads\login.html.backup.txt"
node scripts/portal.mjs restore "$HOME\Downloads\login.html.plan.json" "$HOME\Downloads\login.html.backup.txt"
```

Run restore only when intentionally reverting the same plan. Requires SFTP with read, write and rename support for the existing hotspot folder and temporary storage in the SFTP root. Only the existing hotspot/login.html or hotspot/status.html can be replaced. The tool regenerates edits locally, checks the remote baseline, asks for explicit confirmation, backs up locally under .tikcontrol/portal, stages, verifies and renames. A brief interruption is possible between renames. Retain the plan, backup and printed .previous filename. After a lost connection inspect both files before continuing. Scripts and other assets are not deployed. Test original and edited login, coin, pause, voucher and restore on a spare.

## GCash • owner-operated voucher checkout

Leave disabled until sandbox tests, voucher redemption and merchant approval are complete. The sandbox CLI is documented in phase11-operations.md. Use an isolated private server, HTTPS and owner MFA. The live workflow supports one designated branch and router per server. No real transaction was attempted during development.

1. Configure TIK_ROUTER_MAP with EXPECTED_IDENTITY and BRANCH_ID. Supply TIK_GCASH_ROUTER and TIK_GCASH_BRANCH with those database UUIDs on the API server. The API needs private read-only access to that router.
2. Use a separate authorized hotspot merchant account. Set TIK_GCASH_KEY to its live secret, distinct from license payments. Set TIK_GCASH_SEAL to a securely generated 32-byte key encoded as 64 lowercase hex characters. Back it up independently and keep it stable. Losing the key makes existing checkout codes unreadable.
3. Prepare private, unused, enabled TikControl time-only vouchers. Never sell these through another channel. Branch sales checks the voucher's price, minutes, usage and router identity before accepting a reservation. Confirm the live checkout explicitly. Share only the hosted payment link.
4. After payment, select Verify and release voucher. The server retrieves the checkout directly and checks its reference, payment, mode, currency, amount and refund state. It records a single GCash receipt and reveals the reserved code for the purchaser to redeem. A repeated verification returns the same code. This is attended fulfillment. There is no automatic extension of an existing session or unattended webhook processing.
5. Uncertain reservations stay held. Review them in the merchant dashboard before taking action. Never reissue a code on timeout. Check the latest 100 orders in Branch sales. Review refunds separately. This workflow does not revoke previously redeemed time. Keep GCash receipts separate from counter revenue when reconciling.
