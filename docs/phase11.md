# Phase 11 · Windows and release checks

## Existing Windows PC

Use the same dashboard and existing login. The connector requires Node.js 24 or newer and the public CA certificate already used for the RB4011. No Docker installation is required for the connector. Only use a download from your own TikControl instance. The dashboard names the file TikControl.cjs. The attached review copy is named TikControl-Phase11.cjs and is bound to the private preview.

1. Stop your old connector with Ctrl+C. In PowerShell, run the diagnostic first.

   ```powershell
   $connector = "$HOME\Downloads\TikControl-Phase11.cjs"
   node $connector --check
   ```

2. Confirm the router IP, HTTPS port, read-only user and CA file. Type the password only in the local hidden prompt. The diagnostic uses GET requests, verifies TLS, prints a status table and exits without pairing. It does not enable services, change permissions or write configuration. A pass means the checked response was usable. It does not prove successful payment or client login. Review means an unexpected model, version or incomplete reading. Unavailable means a request or parse failed. Check the router clock, certificate, existing collector and read permissions before troubleshooting further. Never turn off TLS verification.

3. Start the connector with the command below and pair the fresh eight-digit code under MikroTik router. Pairing codes expire after five minutes and five attempts. Paired access ends after eight hours or 15 minutes without authenticated connector requests. Dashboard polling counts as activity. Restart to pair again.

   ```powershell
   node $connector
   ```

4. Optional automatic launch at Windows sign-in uses a per-user Startup shortcut. Run this once in a separate terminal after setting the same connector path. No administrator elevation, stored password or execution policy change is needed.

   ```powershell
   node $connector --install-startup
   ```

   The shortcut launches the read-only copy in %LOCALAPPDATA%\TikControl. You still confirm the connection details, enter the password and pair. Sign out and back in to test. Reinstall after a new download or a change of dashboard origin. To remove just this shortcut, run

   ```powershell
   node $connector --remove-startup
   ```

   If Windows policy blocks shortcut creation, use the normal manual launch. Never schedule the operator or store secrets on a command line.

## Hardware acceptance

Compare model, uptime, active sessions and queue counts against WinBox. Compare a same-day sales reading against each vendo. Verify reconnect after network loss and confirm that returning to the dashboard does not double-count receipts. Test voucher redemption and reversal only on an isolated lab router with an independent console. Follow the Phase 8 recovery procedure before considering production changes. These checks remain outstanding on physical hardware.

## Commercial release procedure

1. Use a private staging checkout, Node.js 24 LTS, a supported Docker Compose engine and OpenSSL. Run npm ci, npm run setup and node connector/build.cjs. Review any generated changes. Keep .env, router files, payment keys and tickets outside source control. For a new installation obtain TIK_SETUP_CODE from the server's private .env. Never send it to customers. Existing accounts do not need this code.
2. Set PUBLIC_ORIGIN to the exact HTTPS site origin without a trailing slash for a future reverse-proxied release. Leave CODEX_PREVIEW_HOST unset outside the private development preview. Terminate HTTPS at a trusted reverse proxy. Keep the API, database and worker private. Do not expose RouterOS ports publicly.
3. Run npm audit, npm run build and npm start. From another terminal run npm test and npm run soak -- 120. Tests require unused local ports 4197 and 4198 and a local PostgreSQL development database. The soak uses a disposable schema, eight synthetic accounts and 14,400 sales rows. The duration argument accepts up to 86400 seconds. Use an extended run on the intended host before estimating capacity. Do not run test workloads against customer systems.
4. Run npm run recovery during a quiet period. The drill creates a fresh PostgreSQL archive, restores into a newly created disposable database, compares organization, user, router, branch and payment counts plus sales totals and migration count, then drops only that test database. The dump itself is unencrypted. Backups reside on the same Docker host. Keep independent encrypted off-site copies and test those separately.
5. Require independent review of security, operator permissions, merchant credentials, payment verification and physical router recovery before public launch. Use MFA at the access gateway while built-in MFA is unavailable. Rate limiting and the operator lock are per process or host. Do not run multiple replicas without coordinating them.

## Workspace acceptance results

The production build and 40 automated tests passed. A local TLS fixture exercised all ten connector diagnostics and rejected an untrusted certificate. The two-minute API check completed 6,516 requests with zero observed errors across eight clients. The 95th percentile was 77 ms and the maximum was 281 ms. These measurements cover scheduled authenticated API reads with synthetic data. They are not a production capacity guarantee. Database recovery passed against a separate database. Windows sign-in, the private RB4011, real GCash transactions and extended endurance testing remain unverified.
