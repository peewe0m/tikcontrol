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

async function acceptance(result) {
  const checks = [
    "Live CPU, memory and active sessions agree with WinBox",
    "Windows restart and fresh pairing worked",
    "Secondary lab router selected with distinct readings",
    "One worker failure and one recovery recorded after simulated outage",
    "Recorded test coin matches the branch ledger after a repeated sync",
    "Original and edited portal support login, coin, pause and voucher",
    "Test voucher redeemed once and quota enforced",
    "Original portal restored and tested",
    "Encrypted router backup restored on compatible isolated hardware",
    "Unused profile applied, verified and reversed in isolated lab",
  ];
  const rl = require("node:readline/promises").createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const manual = {};
  console.log(
    "Record only tests already performed in a lab. Enter skips an item.",
  );
  try {
    for (const item of checks) {
      const answer = (await rl.question(item + " [pass/fail/skip] "))
        .trim()
        .toLowerCase();
      manual[item] = ["pass", "fail"].includes(answer) ? answer : "skip";
    }
  } finally {
    rl.close();
  }
  const file = require("node:path").join(
    require("node:os").homedir(),
    "TikControl-check-" + Date.now() + ".json",
  );
  require("node:fs").writeFileSync(
    file,
    JSON.stringify(
      {
        time: new Date().toISOString(),
        platform: process.platform,
        node: process.version,
        automatic: result,
        manual,
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  console.log("Saved local acceptance record", file);
  if (
    Object.values(manual).some((v) => v !== "pass") ||
    process.platform !== "win32"
  )
    process.exitCode = 2;
}

async function endurance(read, minutes) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080)
    throw Error("Choose 1 to 10080 minutes");
  const fs = require("node:fs");
  const file = require("node:path").join(
    require("node:os").homedir(),
    "TikControl-endurance-" + Date.now() + ".jsonl",
  );
  fs.writeFileSync(file, "", { flag: "wx", mode: 0o600 });
  console.log("Saving one read-only sample per minute", file);
  const start = performance.now();
  let first,
    failures = 0;
  for (let i = 0; i <= minutes; i++) {
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, start + 60000 * i - performance.now())),
    );
    const at = Date.now();
    let ok = false;
    try {
      const current = await inspect(read, null);
      first ??= current;
      ok =
        current.identity === first.identity &&
        current.version === first.version &&
        Date.now() - at < 30000 &&
        performance.now() - start - i * 60000 < 30000;
    } catch {}
    if (!ok) failures++;
    fs.appendFileSync(
      file,
      JSON.stringify({
        at,
        i,
        minutes,
        ok,
        ms: Date.now() - at,
        connectorRSS: process.memoryUsage().rss,
      }) + "\n",
      { flush: true },
    );
    if (!ok) console.error("Reading needs review", i);
  }
  console.log("Completed", minutes, "minutes. Failed samples", failures);
  if (failures) process.exitCode = 2;
}
function compareLab(a, b, device, cents, batch, index) {
  const deviceReading = (x) => x.sales.devices.find((d) => d.device === device);
  const voucher = (x) =>
    x.users.members.filter(
      (m) => m.voucher?.batch === batch && m.voucher.index === index,
    );
  const from = deviceReading(a),
    to = deviceReading(b),
    old = voucher(a),
    now = voucher(b);
  if (
    !a.sales.totals ||
    !b.sales.totals ||
    !a.users.identity ||
    a.users.identity !== b.users.identity ||
    a.sales.today !== b.sales.today ||
    !from ||
    !to ||
    from.unavailable ||
    to.unavailable ||
    old.length !== 1 ||
    now.length !== 1 ||
    !Number.isSafeInteger(cents) ||
    cents <= 0
  )
    throw Error("Incomplete or inconsistent lab readings");
  return {
    coinDelta: to.amounts[0] - from.amounts[0] === cents,
    voucherStarted:
      old[0].stamp === now[0].stamp &&
      !old[0].disabled &&
      !old[0].active &&
      seconds(old[0].uptime) === 0 &&
      old[0].bytes === 0 &&
      (now[0].active > 0 || seconds(now[0].uptime) > 0),
  };
}
module.exports.compareLab = compareLab;
async function labTest(read) {
  const rl = require("node:readline/promises").createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const sample = async () => ({
    sales: await readSales(read),
    users: await registry(read),
  });
  try {
    const device = (await rl.question("Isolated test vendo name: ")).trim();
    const cents = Number(await rl.question("Expected increase in centavos: "));
    const batch = (
      await rl.question(
        "Test voucher batch UUID (never enter the voucher code): ",
      )
    ).trim();
    const index = Number(await rl.question("Voucher index, starting at 1: "));
    const a = await sample();
    compareLab(a, a, device, cents, batch, index);
    await rl.question(
      "On isolated equipment, insert the test coin and redeem the unused voucher. Press Enter after the readings settle.",
    );
    const result = compareLab(a, await sample(), device, cents, batch, index);
    console.table(result);
    if (!result.coinDelta || !result.voucherStarted) process.exitCode = 2;
  } finally {
    rl.close();
  }
}
