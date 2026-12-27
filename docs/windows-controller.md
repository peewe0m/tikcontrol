# TikControl • Windows controller

Use Windows 10 or 11 and Node.js 24 or newer. Extract the complete ZIP, then double-click Start-TikControl.cmd. Alternatively download TikControl.cjs from your dashboard and launch it with Node.

1. Stop any previous connector with Ctrl+C. Verify the prefilled private IP, port, read-only username and local public CA certificate file. Enter the router password in the Windows form. Use a dedicated read-only MikroTik account.
2. Leave Remember on this PC selected on a personal computer. Choose Connect to dashboard and Continue. A successful HTTPS inspection saves the connection under %LOCALAPPDATA%\TikControl using Windows DPAPI for the current Windows account. The public certificate file must remain available.
3. The default browser opens the dashboard. Sign in if needed and choose MikroTik router. Register a name once if this is a new workspace. Enter the eight-digit code from the controller within five minutes. Allow local network access for the trusted dashboard when prompted. Keep the terminal open.
4. On subsequent launches leave the password blank and click Continue. Each new connection still requires a fresh pairing code. Keep your dashboard sign-in separate.

## One menu

Connect, run diagnostics, compare coin and voucher readings, run endurance checks, record acceptance or manage Windows startup. The startup shortcut opens the controller at sign-in. It does not silently pair a browser. Test-specific details such as a voucher batch are requested only for the relevant action.

## Changing or removing settings

Enter a new password when changing the IP, port, username or certificate. The most recent verified profile replaces the previous one for this dashboard address. A different dashboard origin uses separate storage. Unchecking Remember skips saving changes on that run. To delete a profile use Forget saved profile. Remove the startup shortcut separately if enabled. Close any running connector to end its session.

Only use your own Windows account. Programs running as that account can access Windows-protected information. Never send a password, private key or profile file to support. This controller has no router write commands. Configuration changes and their approvals remain in the separate operator.
