# Architecture review · proposed first release

**Decision requested** — approve the local foundation, owner authentication and a read-only router dashboard. Sales imports, portal publishing and router changes have separate acceptance gates. An unavailable source must never display as zero sales.

## Deployment and ownership

- apps/web — Next.js with TypeScript, Tailwind and shadcn/ui. Show last observation time and connection state alongside metrics.
- apps/api — NestJS owns authentication, tenant authorization and input validation. Use secure HTTP-only sessions, CSRF protection, rate limits and MFA for privileged actions.
- apps/worker — poll once per router regardless of viewer count. Apply bounded backoff and mark stale readings. Use a PostgreSQL job table initially to limit memory on the 8 GB workstation. Revisit Redis and BullMQ after measuring queue latency.
- packages/database, contracts, routeros, juanfi and configuration-engine — Prisma migrations, shared validation and adapter boundaries. Keep write credentials absent in phase one.
- infrastructure and tests — Compose on Ubuntu, HTTPS through Caddy and private VPN access. Test with isolated fixtures before connecting a restricted account over verified TLS. No public router ports.

## Data model

Proposed PostgreSQL relations. Each entity has a UUID and creation timestamp. Mutable rows include update time. Every tenant relation carries organization_id with composite tenant foreign keys and row-level policies. Derive the tenant from an authenticated membership. Store credentials in a secret store and database references only.

| Relations | Keys and constraints |
|---|---|
| users, organizations, memberships, sessions | Unique normalized email, unique organization/user membership with role, session digest and expiry |
| locations, routers, vendos | Router references location and secret reference. Vendo references router and a verified device key unique within its source. IP addresses can change. |
| router_metrics, vendo_status_logs | Parent ID, observed time, status and readings. Index parent and descending observation time. |
| hotspot_users, active_sessions, voucher_packages | Scope external identities to router and source. Link sessions to users when known. Never store reusable voucher secrets in logs. |
| integration_sources, sync_cursors | Source belongs to organization. Unique cursor per source and stream. |
| transactions, reported_totals | Unique source and external transaction ID. Store integer minor units, currency, occurrence and sync times. Totals have scope, period and observation time in a separate table. |
| expenses, collections, reconciliations | Location, period, currency and amount. Compare physical collections only against cash sales. Track unexplained variance separately. |
| configuration_templates, template_versions | Unique template and revision pair. Freeze approved parameters, operations, checks and recovery instructions. |
| configuration_plans, approvals, configuration_jobs, configuration_logs | Plan references router, revision, state fingerprint and expiry. Approval binds actor to plan digest. Unique execution key and at most one active write per router. Append step outcomes. |
| router_backups, configuration_snapshots, configuration_rollbacks | Router, encrypted object reference, integrity result and retention date. Recovery links original job to a newly approved plan. |
| portals, portal_versions, publications | Immutable drafts with asset manifest. Link publication to router and previous recoverable version. |
| notifications, audit_logs | Tenant, actor, event time, outcome and redacted context. Append-only audit trail. |

## API and screen flow

All paths below are proposed TikControl routes under /api/v1. They do not imply vendor endpoints.

| Screen | Requests | Behavior |
|---|---|---|
| Sign in | POST /sessions, DELETE /sessions/current | Authenticate owner and revoke session on logout |
| Overview | GET /routers, GET /routers/{id}/metrics | Show router health, timestamp and stale warning |
| Router | GET /routers/{id}/interfaces, GET /routers/{id}/sessions | Return scoped snapshots with pagination |
| Business | GET /vendos, GET /reports/totals, GET /transactions | Show source coverage and discrepancies before charts |
| Portal Studio | POST /portals/{id}/drafts, POST /drafts/{id}/preview | Isolate previews from live devices |
| Configuration Center | [Plan and execution contract](design.md) | Keep execution disabled until recovery tests pass |

### Screen sketches

    Overview                         Configuration review
    [Router] [Last seen] [Refresh]   [Target] [Template revision]
    [CPU] [Memory] [Sessions]        Current | Proposed | Impact
    Interface | RX | TX | Age        Conflicts and dependencies
    Sales source | Coverage          Backup status | Recovery plan
    [View report]                    [Cancel] [Confirm exact plan]

On mobile stack cards and show current and proposed values together for each change.

### First template walkthrough

Create an unused hotspot profile. Choose a unique name, positive upload and download rates with explicit units, and a positive shared-user count. Verify version and supported limits. If an equivalent profile exists, return unchanged. Block a conflicting name. Never assign users implicitly. After approval, verify the resulting fields and unchanged assignments. Before any reversal, confirm identity, unchanged contents and absence of references. Require explicit deletion approval.

## First release acceptance

A second tenant cannot read the first tenant's router. A failed poll visibly ages the last observation. Refreshing two browser tabs does not double polling. Network loss triggers bounded retries. A test adapter rejects all writes. No private artifacts enter source control. Validate these checks before a production connection.
