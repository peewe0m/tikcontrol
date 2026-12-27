# Phase 9 · Hotspot users and vouchers

This lab release targets RouterOS 7.22.1 stable. It uses the existing paired HTTPS connector for reads. The local operator requires a separate account, explicit confirmation and the backup procedure in [Phase 8](phase8.md). Keep the monitoring account read-only.

## Inspect and prepare

1. Stop the previous connector with Ctrl+C. Start the new read-only connector in PowerShell.

   ```powershell
   node "$HOME\Downloads\TikControl-Phase9.cjs"
   ```

2. Pair with TikControl. Open **Hotspot users**. Sample mode lets you preview packages without access to the router. Choose **Read hotspot users** for the live list. It refreshes every 30 seconds while open. Search by masked user label, RouterOS item ID, profile or batch. The Sessions tab shows uptime and traffic totals. RADIUS sessions can appear without a matching local user.
3. **Vouchers** uses an existing hotspot profile. Choose a package name, profile, price in PHP, time in minutes, data in MiB and 1–100 tickets. Zero means unlimited for one quota. Both cannot be zero. The first exhausted allowance ends eligibility. The price is a voucher face value. It does not rewrite the coin acceptor or JuanFi firmware.
4. Select **Preview batch**, then **Save package** for reuse in this browser. **Save issuance plan** requires a live reading. Keep the downloaded plan private. It expires ten minutes after the reading. The plan contains no redeemable codes.

## Issue and print on an isolated lab router

Verify the profile and any login scripts against a copy of the actual portal. The supplied portal uppercases the voucher and sends an empty password. This release uses a random 16-character uppercase code as the hotspot username with a blank password. Treat the entire code as a password. Protect hotspot username logs and use an HTTPS captive portal. Do not distribute tickets until you test one end to end.

Run in a second terminal with the actual filenames. The operator can make real changes.

```powershell
node "$HOME\Downloads\TikControl-Phase9-Operator.cjs" "$HOME\Downloads\TikControl-users.json"
```

Review the operator identity, target, quantity, profile, price and limits. Confirm only if correct. Download the encrypted backup via WinBox as described in Phase 8. After verification, the operator stages users disabled, checks quotas, then enables and checks each voucher. It saves a private local HTML file in the current user's .tikcontrol folder. Open the indicated file locally and use Ctrl+P to print or save a protected PDF.

Press Enter to keep the batch at the deletion prompt. Reversing a batch requires another backup and explicit DELETE approval. It is restricted to unchanged identifying fields, no active sessions and zero recorded usage. Destroy any copies of cancelled tickets. Never distribute the sheet after reversal.

RouterOS changes are sequential. A failure may leave a partial batch. Stop, read the local JSONL audit and inspect the TC9 batch comments in WinBox before any retry. Unverified batches do not produce a ticket sheet. Preserve the comments for matching and replay detection. Deleting comments, resetting counters or changing the profile can invalidate tracking.

## Manage and reconcile

- Enable or disable an inactive local user by saving its plan and reviewing it through the same operator. The Expired filter reflects time or byte exhaustion, not a calendar expiry. The bulk retirement action disables up to 100 eligible spent TikControl vouchers across the entire list. It never deletes them.
- Record payment only after collecting the stated amount. Reconcile compares counted JuanFi cash with the same router day's complete V1 collector totals. Voucher receipts are shown separately. Opening a session or issuing a voucher never counts as a sale. Export the daily comparison to JSON. Values use centavos.
- Packages, manually recorded receipts and cash counts are browser-local, scoped to the signed-in email and router identity. Use one cashier browser and distinct router identities. Clearing site data removes these records. A daily comparison is a snapshot and cannot establish payment history from aggregate counters.
