# JuanFi integration decision

**Start with read-only monitoring.** A sale, a voucher and a hotspot login are different events. Only credit revenue from a verified payment record. If the source only provides totals, show those as reported totals with their period, coverage and last observation time. Leave transaction counts unavailable.

## What we can verify

| Evidence | Consequence |
|---|---|
| The [vendor site](https://juanfi.juansystems.com/) loads a [firmware catalog](https://juanfi.juansystems.com/data/juanfi-versions.json) listing 4.0 through 4.4. The linked repository's [latest tagged release](https://github.com/ivanalayan15/JuanFi/releases/latest) was 3.3 at review. | Track firmware, portal and router script revisions separately. The catalog does not identify installed firmware. |
| The [upstream guide](https://github.com/ivanalayan15/JuanFi/blob/90f6142c74724eb3bdbc7c1d726327a802e2bc90/README.md) describes updating income totals on login. The supplied export separately contains sales logic in hotspot profiles, scripts and scheduled tasks, including reset references. | Preserve all three. A snapshot cannot establish that every payment was recorded once. Never sum repeated counter readings. |
| The supplied login and status pages reference vouchers and coins. Portal scripts contain browser storage, network requests and pause/resume logic. | Keep functional scripts unchanged. Preview sanitized markup with network access blocked. Test the complete portal separately in a lab. |
| The operator uses a website for reports. The supplied public URL provides downloads. | The actual report screen and supported export method remain unverified. Do not automate a private login or assume an API. |

## Qualification tests by catalog version

These tests reflect vendor release notes. No version has passed lab validation yet.

| Version | Test on a matching device |
|---|---|
| 4.0 | Separate time extensions from new purchases and exclude unrelated e-loading revenue. |
| 4.1 | Test auto-login, resume and MAC-based vouchers. A reused voucher cannot identify a payment. |
| 4.2 | Verify timestamps across restart and extension, including clock loss. |
| 4.3 | Check purchase timer and display behavior after a portal change. |
| 4.4 | Confirm board and LAN connectivity before assigning device health. |
| Later | Require vendor evidence and repeat applicable tests before enabling features. |

## Acceptance exercise

1. Obtain the version label and one redacted report with headings, reporting period, timezone and any export options. Use consistent aliases for devices and reference IDs. Omit access codes, tokens, customer details and private links.
2. Compare one closed business day by device and payment method. Preserve original timestamps and record synchronization time separately. Check whether timestamps represent coin acceptance, voucher issuance or login.
3. In a lab, test two equal payments in one minute, a reconnect, a time extension, a duplicate import and a midnight reset. Expect two distinct equal payments, no extra revenue on reconnect or replay and no negative sale from the reset.
4. If stable IDs exist, import one page atomically with its cursor. Quarantine changed amounts under the same ID. Without reliable identity, retain totals separately and flag missing intervals. Never add counter totals to imported payments.
5. Enable transaction reporting only after unexplained differences are resolved. Keep optional GCash disabled until payment confirmation and reversal handling are verified.

## Phase 5 · Read-only sales counters

Download the updated connector in Sales reports. Stop the previous process with Ctrl+C, start the new file and pair in router setup. Select **Read sales counters** to enable polling in this tab. Compare a device and period with the JuanFi report using the router date before relying on the figures.

The connector reads the router date, lists script names and requests the source of matching JF-Sales-<device>-State-V1 records only, excluding the Test record. It never executes scripts. Only parsed counter data and device labels are returned to the paired tab. No sales history is persisted. This custom 16-field format is not guaranteed on other installations.

Each refresh replaces the snapshot. Totals cover discovered records only and are withheld for missing, unreadable or out-of-date records among those discovered. Unallocated amounts remain separate. These counters cannot establish individual payments, payment method or commercial license revenue. If access fails, keep the read-only role and check the collector format and permissions.

## Phase 7 · Portal editor

Extract a trusted hotspot archive locally and keep an untouched copy of the entire folder. Open Portal editor and choose a UTF-8 login.html or status.html with explicit head and body tags. Each import edits one page. The preview models the banner and plain-text buttons only. Uploaded code never runs in the editor. Original scripts remain executable in the exported page.

Download the original before exporting. Verify the backup is saved, then place the export under its original name in a separate test copy of the hotspot folder. Keep all dependencies alongside it. Check mobile layout, login, coin insertion, voucher redemption, pause and resume on an isolated test hotspot. Restore by copying the original page back after stripping the .backup.txt suffix. Start each new edit from the original. No router files are changed by the editor.
