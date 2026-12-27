# Phase 8 operator guide

**Lab release for RouterOS 7.22.1 stable.** Use an isolated lab router with console access. Production execution and full backup restoration have not been validated on hardware. Keep your existing read-only connector credentials unchanged.

## Preview and inspect

1. Run TikControl-Phase8.cjs in PowerShell with Node 24 or newer. Stop any older connector first. Pair the new code in your dashboard.
2. Open Configuration. Try sample uses synthetic data. Inspect router requests only the selected category through the paired local bridge. Rule inspection reads filter or NAT rows locally and returns order, selected match fields and an extra-condition flag. The browser never receives operator credentials.
3. Check the exact target, RouterOS version, proposed values, warnings and any conflicts. Approve the simulation and select Simulate and verify. Roll back simulation discards the temporary result. Only a verified simulation of an inspected router offers Save operator plan. Save it locally in a private folder. It contains configuration data. Never commit or share it.
4. The plan expires ten minutes after inspection. Obtain a new plan after any change. Plans are untrusted input. The terminal rebuilds the proposal from its own fixed templates and compares the selected live fields. Review the terminal proposal independently.

## Live lab operation

Use a separate, individually assigned operator account with only the permissions required for HTTPS REST, the chosen change and encrypted backup. Do not expose management ports publicly. Keep an independent console session, ensure free space for two backups, and prevent concurrent edits from other computers. The local lock only covers the same OS user and IP. Save an independent recovery copy before initial lab testing.

Run this command only when ready to review a live change on lab hardware. Adjust paths to the actual downloads.

```powershell
node "$HOME\Downloads\TikControl-Operator.cjs" "$HOME\Downloads\TikControl-plan.json"
```

- Enter the lab router IP, port, public CA path, operator credentials and a new backup passphrase. Store it separately. Review the host, actor, identity, version, risk and exact diff. Press Enter to decline or type the displayed APPLY phrase to authorize this operation.
- The operator requests an encrypted RouterOS backup. In WinBox Files, download the indicated .backup to a secure local folder with its original name. Enter the full path. The tool compares the name and byte count. Confirm COPIED only if you have the file and passphrase. Size checks cannot prove restorability. A mismatch or stale inspection stops the change.
- The tool attempts one configuration mutation, then reads the result. Only the reviewed fields are checked. Observe client service and management reachability independently. Confirmation of configured fields cannot prove network behavior.
- Filter and NAT rules append disabled. The filter covers invalid forwarded traffic entering one interface. NAT covers outbound masquerade on a private subnet. Neither changes the input chain. A new hotspot server also starts disabled. Inspect rule order, jump chains, FastTrack, interface lists, VPN exemptions, portal and DHCP dependencies before any manual activation. No activation is automated. Existing rules are never reordered.
- Address, queue, DHCP network, DNS and identity changes may take effect immediately. The new user profile is unassigned. DHCP network settings do not create pools or servers. Review routes, management dependencies and external references separately.

## Recovery

After verification, the terminal offers an immediate reversal. Press Enter to keep the change. To undo, inspect the proposed reversal and confirm DELETE for a newly created object or RESTORE for the prior DNS list or identity. This requires a second encrypted backup and local copy check. The operator checks object identity, marker, fields and selected references, then verifies the original snapshot. It cannot discover all references inside scripts or external systems. Decline if dependencies are uncertain.

Each run writes a private JSONL log in the user's .tikcontrol directory. It includes target, operator, timestamps, diff, backup names, phases and outcome. Protect the directory with OS permissions. This is a local file, not a centralized tamper-proof audit service.

If interrupted or verification fails, do not retry automatically. Read the last event and use an independent console to compare the router with the original plan and backup. A missing response can mean the change already happened. Check the exact object ID and TikControl marker before considering manual reversal. The automatic reversal is available only in the same session. Never delete a pre-existing object. Keep the lock until no operator is running and the state is reconciled.

Full restoration is a separate disruptive last resort. Use a compatible lab device, matching RouterOS release and a maintenance window. Confirm the correct pre-change backup and passphrase. Use WinBox Files to upload the original encrypted backup if absent. Select Restore only with explicit authorization for configuration replacement and reboot. Verify console access, interfaces, DHCP, DNS, hotspot login, sales counters and management access after recovery. Keep protected copies until recovery has been tested.
