# Discovery log

## Development environment

Reported Windows 10 Home x64 build 19045 with about 8 GB RAM, VS Code, Node 26.5.0, npm 12.0.1, Git 2.55.0 and WSL 3.0.1. Docker installation remains pending. Check installed distributions with `wsl -l -v` and validate current host support before choosing a container runtime. Use Ubuntu for sustained testing. VPS and domain selection can wait.

## Portal inventory

The supplied RAR lists six HTML pages including login, status and logout, a stylesheet, a vendo identifier file, a logo, two audio assets and four JavaScript files. Start with logo, colors and text in an isolated draft. Preserve the routing, payment and configuration files. The inventory alone cannot establish payment support or software version.

Two flash binaries were supplied. Neither establishes the source revision or an authoritative sales interface. No firmware was run or flashed.

## Open questions

1. Verify which management services are reachable over the private management path.
2. Match the installed JuanFi release to an upstream tag or documented build.
3. Check whether the JuanFi website supports transaction export or documented read-only access. Reconcile a redacted daily report with individual transactions before importing revenue.
4. Document management connectivity and a recovery path independent of the router connection being changed.

Keep device images, portal originals, credentials, backups and customer records outside version control.

## Confirmed integration targets

WinBox and the router export agree on RouterOS 7.22.1 stable for the RB4011iGS+ (ARM). The export contains hotspot profiles, queues, scripts and scheduled tasks. Review dependencies before proposing changes. Preserve existing automation by default.

The operator checks sales through the [JuanFi website](https://juanfi.juansystems.com/). Sales references in the router export do not establish a complete ledger. Check for stable transaction IDs, machine identifiers, timestamps, amounts and reversals in a redacted website report. No website API has been verified.
