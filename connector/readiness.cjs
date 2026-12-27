// Read-only diagnostics. No resource names, counters or secrets in the report.
async function readiness(read) {
  const result = {};
  const check = async (label, fn) => {
    try {
      result[label] = (await fn()) ? "pass" : "review";
    } catch {
      result[label] = "unavailable";
    }
  };
  await check("RB4011 and RouterOS 7.22.1", async () => {
    const first = await inspect(read, null);
    const second = await inspect(read, first);
    return (
      /^RB4011/.test(first.model) &&
      /^7\.22\.1(?: \(stable\))?$/.test(first.version) &&
      first.identity === second.identity &&
      second.interfaces.length > 0
    );
  });
  await check("Hotspot accounts", async () => {
    const s = await registry(read);
    return !!s.profiles.length && !!s.today;
  });
  await check("JuanFi counters", async () => !!(await readSales(read)).totals);
  for (const name of [
    "configuration",
    "queues",
    "network",
    "dns",
    "hotspot",
    "filter",
    "nat",
  ]) {
    await check(
      name,
      async () => !!(await configurationRead(read, "/" + name)).identity,
    );
  }
  return result;
}
module.exports.readiness = readiness;

// A current-user shortcut starts only the interactive monitoring connector.
function startup(remove) {
  if (process.platform !== "win32")
    throw Error("Startup shortcuts require Windows.");
  const { join } = require("node:path");
  const files = require("node:fs");
  const folder = join(process.env.LOCALAPPDATA, "TikControl");
  const target = join(folder, "TikControl.cjs");
  const ps = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  if (!remove) {
    files.mkdirSync(folder, { recursive: true });
    if (__filename !== target) files.copyFileSync(__filename, target);
  }
  const command = `
 $ErrorActionPreference='Stop'
 $link=Join-Path ([Environment]::GetFolderPath('Startup')) 'TikControl Read-only.lnk'
 $shell=New-Object -ComObject WScript.Shell
 $shortcut=$shell.CreateShortcut($link)
 if ((Test-Path -LiteralPath $link) -and $shortcut.Description -ne 'TikControl read-only connector') {throw 'Shortcut name already in use'}
 if ($env:TC_ACTION -eq 'remove') {
   if(Test-Path -LiteralPath $link){Remove-Item -LiteralPath $link}
 } else {
   $shortcut.TargetPath=$env:TC_NODE
   $shortcut.Arguments='"'+$env:TC_FILE+'"'
   $shortcut.WorkingDirectory=Split-Path $env:TC_FILE
   $shortcut.Description='TikControl read-only connector'
   $shortcut.Save()
   if(!(Test-Path -LiteralPath $link)){throw 'Shortcut creation failed'}
 }`;
  require("node:child_process").execFileSync(
    ps,
    ["-NoProfile", "-NonInteractive", "-Command", command],
    {
      env: {
        ...process.env,
        TC_NODE: process.execPath,
        TC_FILE: target,
        TC_ACTION: remove ? "remove" : "install",
      },
      stdio: "inherit",
    },
  );
  console.log(
    remove
      ? "Startup shortcut removed."
      : "Shortcut installed for this Windows account. At sign-in, confirm settings and enter the read-only password locally.",
  );
}
