# TikControl

A development dashboard for JuanFi hotspot operators. The first deployment targets one MikroTik RB4011 and one owner. The existing portal and vending devices continue operating independently.

**Phase 4 · Read-only monitoring.** See [router setup](docs/monitoring.md). Keep the app private. The first visitor can create the master admin account. Use a unique development password (12–128 characters) and store it in a password manager. There is no email recovery or MFA yet. Sessions last eight hours. Owner account shows the last 15 authentication events and a sign-out control. Settings changes the browser theme. Router polling requires private worker settings. Payment integration remains disconnected.

- [Development sequence and release checks](ROADMAP.md)
- [JuanFi compatibility and sales evidence](docs/juanfi.md)
- [Architecture and data model for approval](docs/review.md)
- [Hardware, portal and integration findings](docs/discovery.md)
- [Proposed architecture and change controls](docs/design.md)

The compatibility target starts at JuanFi 4.x. Each release needs independent testing. Registrations have no planned software cap. Capacity will be measured under load.

## Local setup

Use Node.js 24 LTS and Docker Compose v2. For existing installations, stop the app and rerun npm ci and npm run setup to apply migrations. Run in a terminal inside the repository. On Windows 10, use an Ubuntu WSL2 distribution with a working Docker engine or a separate Ubuntu test host if Docker Desktop does not support the host build.

    npm ci
    npm run setup
    npm run dev

Open http://127.0.0.1:3000 and run `npm test` in a second terminal after all three services are online. For a production-mode local test, stop dev with Ctrl+C, run `npm run build` then `npm start`. Restart dev after changing backend code.

Setup generates a private .env once, starts PostgreSQL on loopback port 5433, generates Prisma Client and deploys migrations. Keep .env paired with the database volume. Never commit it. Stop PostgreSQL with `docker compose stop`. For an existing local PostgreSQL instance, set DATABASE_URL in .env to a dedicated empty development database and use `npm run migrate` instead of setup.

The authenticated Next.js dashboard requests GET /api/v1/health to NestJS on loopback port 4000. A worker updates one database row every five seconds. Missing or older than 20 seconds returns HTTP 503. The dashboard polls every 15 seconds. Anonymous health requests return 401. The test suite creates a disposable PostgreSQL schema locally and uses port 4197. Run it only on a development machine. No customer or router data is seeded. Tenant authorization, job processing and router integration are future phases.

## Master admin and customer licensing

The primary owner opens the commercial dashboard. My workspace returns to the owner's router view. Refresh the page after deploying changes. On new installations complete primary setup privately before enabling other visitors.

1. Register with a separate email in another browser profile. Confirm ownership independently before accepting the application.
2. Select Accept, then Generate key. Copy the key immediately and deliver it privately. Generating a replacement invalidates the previous unused code.
3. After approval the customer can sign in and activate with the account-bound key. This includes customers approved before this migration. Full customer access lasts until revoked. Master admin privileges are never granted by a key.
4. Record each received payment once using PHP and a unique receipt reference. Total sales is the sum of manual receipts including those for removed registrations. No payment collection, refunds, subscriptions or JuanFi machine revenue are included.
5. Revoke ends customer sessions and invalidates access. Delete removes the registration from the list, anonymizes its login and ends sessions. Organization data, payment and audit history are retained.

Signed in counts customers with at least one valid session, including those awaiting activation. Active now counts those with a visible tab reporting in the last five minutes and a valid session. This measures browser presence, not actual interaction. The dashboard refreshes every 30 seconds. The router worker is still assigned to the primary organization only.

Cloud preview supports a tab-memory session when embedded cookies are blocked. You may need to sign in again after a refresh. Keep the development preview private.
