# Phase 11A–I • Private lab guide

Use Node 24 or later. Back up the database, then run npm ci, npm run migrate, npm run build and restart the API, worker and web server together. Migration 0007 adds history and the authenticator replay counter. Avoid running an older worker once multiple routers are registered. Run npm test with the local web server on port 3000 and a disposable local test schema available.

## A and B • Monitoring and sales

Register each router in MikroTik router. The selector lists worker state. Pairing on a Windows PC overlays a single local reading and does not configure a background connection. Disconnect before switching. Use different RouterOS identities within each organization.

Use a worker on a trusted private route. Set TIK_ROUTER_MAP to an absolute path outside Git with a JSON object like this. Replace the keys with worker IDs from the router page. Restrict file permissions to the worker. Never expose the router to the public Internet.

```json
{
  "replace-with-router-uuid": {
    "ROUTER_IP": "10.10.10.1",
    "ROUTER_USER": "tikcontrol",
    "ROUTER_PORT": "443",
    "ROUTER_PASSWORD_FILE": "/private/router.password",
    "ROUTER_CA_FILE": "/private/router.crt",
    "EXPECTED_IDENTITY": "RB4011",
    "BRANCH_ID": "replace-with-branch-uuid"
  }
}
```

Omit BRANCH_ID for monitoring only. With no map, legacy worker settings apply only to the oldest primary router. With a map, only listed IDs are polled. Check identity and branch ownership before enabling automatic sales. A branch mapping covers every vendo on that router. For split branches use the individual browser picker instead. The worker rereads counters about once a minute. Review skipped imports in worker logs. Test a controlled outage in isolation and confirm one failure and one recovery in the worker history. Up to 50 transitions and 60 samples with 32 interfaces each are retained. There is no email or SMS delivery.

Browser auto-save requires the branch view open, a paired connector and fresh readings. Reopen the same branch and device to retry a pending upload. One pending batch is retained locally per selection. Never clear local storage with unsaved data. The custom V1 counters give daily snapshots. Gaps across midnight, lowered counters and transaction-level reconciliation require independent sales evidence. Last saved time does not prove a machine is online.

## C and D • Finance and recovery

Use Branch sales to record expenses under a unique reference per day. Verify the date, amount and branch before confirming. Entries are permanent in this version. Net equals saved JuanFi counters less expenses. Cash and voucher receipts appear separately to avoid double-counting. CSV exports daily summaries. Print to PDF through the browser.

Run npm run recovery in a quiet window. It creates a new dump and checks an isolated restore. Keep protected copies off-host, including the router backup, passphrase stored separately, and all portal files. Check SHA-256 against the operator's local-copy-checked entry before using the copy. On a compatible isolated spare verify console access, restore and compare configuration, login, sales and routing before accepting recovery. Never rehearse on the production router.

## E and F • Portal and configuration

Download the original HTML and reselect the downloaded file for a byte comparison before exporting edits. Test both versions in a lab. Preserve scripts and assets. Check coin, login, pause and voucher redemption. Restore the original folder and repeat. Run the downloaded operator with --history in a terminal for local job summaries. Inspect any job marked for review before acting. A log is not permission to replay a plan. Undo still requires the original interactive session. Verify an unused profile and each subsequent template separately.

## G • Master MFA

Generate a unique 32-character Base32 secret in a trusted authenticator provisioning tool. Enroll the same secret as SHA-1 TOTP with six digits and 30-second periods. Store it outside Git as TIK_MASTER_TOTP on the API server. Confirm recovery access and synchronized time before restarting. Sign out existing sessions. Test master login, replay rejection, and normal customer access. Leaving the variable unset keeps password-only access. Employee-level roles are still outstanding.

## H • Optional sandbox

Use only an authorized PayMongo sandbox merchant. Supply PAYMONGO_TEST_KEY through a private environment. Run node scripts/gcash-lab.mjs create, complete the test checkout, then run node scripts/gcash-lab.mjs followed by the returned checkout ID twice. Verify one simulated 60-minute grant and one duplicate response. Test data stays in the user's home SQLite file. No production time is issued. Provider compatibility and real hotspot fulfillment remain unverified.

## I • Windows acceptance

Download the updated connector from the dashboard. Run the following in an interactive PowerShell window.

```powershell
node "$HOME\Downloads\TikControl.cjs" --acceptance
```

Record only completed checks. The report under your user profile separates automated results from operator answers. Skipped, failed or unavailable items leave acceptance incomplete. Stop before commercial rollout if recovery, payments or customer isolation remain unverified. Ubuntu deployment and burn testing are deferred.
