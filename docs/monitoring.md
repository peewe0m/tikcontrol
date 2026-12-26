# Read-only MikroTik monitoring

The first adapter targets RouterOS 7 HTTPS REST on one private router. The dashboard registers a display name only. Registration creates a TikControl record and queues the first check. It never configures RouterOS.

## Before connecting a real router

Run the worker on a trusted LAN or routed VPN. A Cloud preview cannot reach a home network merely because both use private addresses. Keep management ports off the public internet. Confirm the HTTPS REST service is available privately and use a dedicated read-only account with only the permissions required for REST and reading these resources. Check RouterOS group policies carefully. Avoid using the administrator account.

The certificate must be trusted and include the private IP as an IP subject alternative name. If these prerequisites are missing, leave the integration disconnected pending an approved network change.

## Worker settings

Set these in the worker environment or local ignored root .env. Never paste the password into chat. Store it in a restricted file outside the checkout, preferably a mounted secret. Grant read access only to the worker identity. The worker removes one final newline.

| Variable | Value |
|---|---|
| ROUTER_IP | Private IPv4 address reachable from the worker |
| ROUTER_PORT | HTTPS port, defaults to 443 |
| ROUTER_USER | Dedicated read-only username |
| ROUTER_PASSWORD_FILE | Absolute path to the password file |
| ROUTER_CA_FILE | Optional absolute path to the PEM CA bundle for private certificates |

After updating the checkout, stop the local app and run `npm ci`, `npm run setup`, then `npm run dev`. Restart after changing environment settings. Sign in, choose **MikroTik router**, enter a name and select **Register router**. Turn off **Sample data** to see measured values on the dashboard. Missing JuanFi data remains unavailable.

## Verification

Compare identity, version, uptime, CPU and RAM with WinBox. Compare active session count and profile, queue and DHCP server counts. Per-interface receive and transmit rates are averages between byte counter samples. Do not add bridge and physical interface traffic together. Only the latest snapshot is retained. No subscriber names or passwords are requested.

The worker uses fixed GET requests with six-second request timeouts. It schedules successful polls about 15 seconds apart and backs off to four minutes after repeated errors. Check the timestamp. Errors or readings older than 45 seconds mark data stale. Retry after correcting the connection. To stop monitoring, unset the worker connection variables and restart it.

The automated tests use fixtures and isolated PostgreSQL records. Hardware compatibility, permissions, certificate trust and matching WinBox readings require a separate live check. No router writes, sales imports or historical traffic graphs are enabled by this adapter.

## Windows connector for the private preview

Use My workspace on the master account. Choose Add router for a new workspace or Continue router setup for an existing registration. Only one registration is supported. Open the dashboard in a separate Edge or Chrome tab on the same Windows PC as your router test. Download TikControl.cjs there. Each download is scoped to the dashboard origin.

Run `node "$HOME\Downloads\TikControl.cjs"` from PowerShell. Check the displayed origin and confirm the private router address, port, read-only username and public CA path. Enter the password at the hidden prompt. After read-only checks succeed, enter the eight digits in the dashboard within five minutes. Allow browser access to the local network if prompted. The code expires after use or five incorrect attempts.

The connector listens only on 127.0.0.1 port 47831 and checks browser origin and session. It sends metrics directly to that tab, without syncing to the server or other devices. Keep the console open. Disconnect before switching accounts and stop with Ctrl+C. Restart the connector after reloading the page. The separate server worker uses its own configuration and may remain disconnected.

Developers should run `node connector/build.cjs` after editing the adapter or connector to refresh the downloadable file.
