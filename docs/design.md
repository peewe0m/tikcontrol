# Design proposal for review

Next.js renders forms and reports. NestJS authorizes each request against organization and router ownership. PostgreSQL stores organization-scoped records. A worker handles synchronization and approved changes over a private connection using the API supported by the installed RouterOS release. Keep monitoring credentials separate from write access.

## Configuration Center

Version each template with a parameter schema, supported versions, required capabilities, resource identity, conflict checks, approved operations, risks, verification and recovery steps. Cover hotspot servers and profiles, bandwidth, queues, firewall, DNS, DHCP, addressing and system settings.

Proposed endpoints under /api/v1

| Request | Effect |
|---|---|
| GET /templates | Return compatible options and input schemas |
| POST /plans | Inspect live state and preview a diff without writing |
| POST /plans/{id}/approve | Record explicit approval of the exact plan and any deletions |
| POST /plans/{id}/execute | Queue once after validating authorization and approval |
| GET /jobs/{id} | Show step outcomes and verification |
| POST /jobs/{id}/rollback-plan | Preview reversal through the same approval flow |

Accept typed values only. Reject raw commands. Treat matching resources as unchanged and flag conflicting ones. Lock each router, recheck live state and invalidate stale plans. Require a verified backup before writes and independent recovery for management access changes. Stop on ambiguity and reconcile before retrying. Record actor, time, redacted diff, backup reference and verified, failed, partial or unknown outcome.

## Portal Studio

Import original or customized portals into isolated drafts. Disable active scripts in the visual preview. Expose supported text, images, layout and styling. Test behavior separately in a lab. Publish only after backup and explicit confirmation. Retain the previous version and verify recovery.

## Sales

Preserve source identifiers, transaction time and synchronization time. Enforce uniqueness per organization and source once the identifier is verified. Never infer cash received from active sessions.
