# TikControl

A planned web dashboard for JuanFi hotspot operators. The first deployment targets one MikroTik RB4011 and one owner. The existing portal and vending devices continue operating independently.

**Phase 2 · Local foundation.** The dashboard checks the API, PostgreSQL and worker. No authentication or router connection yet. Keep this development build on localhost.

- [Development sequence and release checks](ROADMAP.md)
- [JuanFi compatibility and sales evidence](docs/juanfi.md)
- [Architecture and data model for approval](docs/review.md)
- [Hardware, portal and integration findings](docs/discovery.md)
- [Proposed architecture and change controls](docs/design.md)

The compatibility target starts at JuanFi 4.x. Each release needs independent testing. Registrations have no planned software cap. Capacity will be measured under load.

## Local setup

Use Node.js 24 LTS and Docker Compose v2. Run in a terminal inside the repository. On Windows 10, use an Ubuntu WSL2 distribution with a working Docker engine or a separate Ubuntu test host if Docker Desktop does not support the host build.

    npm ci
    npm run setup
    npm run dev

Open http://127.0.0.1:3000 and run `npm test` in a second terminal after all three services are online. For a production-mode local test, stop dev with Ctrl+C, run `npm run build` then `npm start`. Restart dev after changing backend code.

Setup generates a private .env once, starts PostgreSQL on loopback port 5433, generates Prisma Client and deploys migrations. Keep .env paired with the database volume. Never commit it. Stop PostgreSQL with `docker compose stop`. For an existing local PostgreSQL instance, set DATABASE_URL in .env to a dedicated empty development database and use `npm run migrate` instead of setup.

The Next.js app proxies GET /api/v1/health to NestJS on loopback port 4000. A worker updates one database row every five seconds. Missing or older than 20 seconds returns HTTP 503. The dashboard polls every 15 seconds. This checks local infrastructure only. No customer or router data is seeded. Tenant authorization, job processing and router integration are future phases.
