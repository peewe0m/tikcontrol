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

## Phase 8A · Configuration preview

In Configuration, use Try sample without a connection. Guest at 2 Mbps upload, 5 Mbps download and one shared user should show Unchanged. Change the rate to trigger Conflict or use GuestPlus to simulate creation. Test a rename separately.

For live inspection, replace the running connector with the latest dashboard download, pair again and select Inspect router. The paired local GET /configuration reads version, identity and hotspot user profile names, rates and shared-user counts. Revision 1 is limited to RouterOS 7.22.1 stable. Literal field comparison can flag equivalent rate formats for manual review. No assignments, scripts or credentials are returned.

Approval rechecks the inspected fields within two minutes. Simulation copies only these fields, verifies the proposed state and allows restoring the copy. Closing the dialog discards its history and snapshots. This implementation has no router write path. Full encrypted backups, persistent audit, independent recovery, additional templates and production execution remain pending. Keep monitoring permissions unchanged.

## Phase 8B · Simple queue preview

Select Simple queue · bandwidth. The sample Office queue covers 192.168.40.0/24. Try 192.168.40.52 to see a conflict or 192.168.50.0/24 to simulate a new aggregate cap. Upload and download are integer Mbps from the target's perspective. A bare IPv4 address represents a single /32. Enter aligned network addresses for larger ranges.

The authenticated local GET /queues reads version, identity and selected simple queue fields. Only this template requests queue targets. No names or targets are sent to the dashboard server. Unsupported targets such as interfaces require manual review. Disabled, dynamic and parent queues still count in overlap checks. Unchanged compares the inspected fields only. Check queue ordering, FastTrack, packet marks and hotspot policies separately. Simulations do not predict effective throughput or change router settings.

## Phase 8C · Network previews

The paired local GET /network reads enabled interface names, IPv4 address records and DHCP network settings. The IPv4 template supports private hosts with /8 through /30 prefixes that fit within an RFC 1918 range. The DHCP template requires an existing enabled, static gateway with the same prefix. It sets one client DNS address in the proposed network. It does not configure pools, leases or server instances.

The paired local GET /dns returns the static resolver list and a flag indicating DNS over HTTPS. The simulation replaces the entire static list with one or two IPv4 addresses. It blocks active DNS over HTTPS. Verify resolver reachability independently.

Try sample with the defaults. Change the address to 192.168.50.2/24 for an overlap, or set the DHCP gateway to 192.168.50.9 for a mismatch. No ARP probing, route validation, remote changes or real backup operations occur.
