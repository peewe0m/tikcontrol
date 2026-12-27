// Windows-only local profile. No password in command arguments, URLs or environment.
function winCall(script, input, gui = false) {
  const exe = require("node:path").join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const prelude =
    "$ErrorActionPreference='Stop';[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);";
  const command = Buffer.from(prelude + script, "utf16le").toString("base64");
  const r = require("node:child_process").spawnSync(
    exe,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-STA",
      "-EncodedCommand",
      command,
    ],
    { input, encoding: "utf8", windowsHide: true },
  );
  if (r.status !== 0)
    throw Error(
      gui
        ? "Windows could not display the setup form."
        : "Windows could not protect or open the local profile.",
    );
  return r.stdout.trim();
}
function protectProfile(value, decrypt) {
  return winCall(
    `Add-Type -AssemblyName System.Security
 $payload=[Convert]::FromBase64String([Console]::In.ReadToEnd())
 $result=[Security.Cryptography.ProtectedData]::${decrypt ? "Unprotect" : "Protect"}($payload,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Console]::Write([Convert]::ToBase64String($result))`,
    value,
  );
}
function profileSettings(input, saved, site, fingerprint) {
  const { ip, port, user, ca } = input;
  if (
    !privateIP(ip) ||
    !/^\d{1,5}$/.test(port) ||
    +port < 1 ||
    +port > 65535 ||
    !user ||
    /[:\x00-\x1f]/.test(user) ||
    !ca
  )
    throw Error(
      "Check the private IPv4 address, port, username and certificate.",
    );
  const same =
    saved &&
    saved.site === site &&
    saved.ip === ip &&
    saved.port === port &&
    saved.user === user &&
    saved.ca === ca &&
    saved.fingerprint === fingerprint;
  const password = input.password || (same && saved.password);
  if (!password)
    throw Error(
      "Enter the read-only password for a new or changed connection.",
    );
  return { ip, port, user, ca, site, fingerprint, password };
}
module.exports.profileSettings = profileSettings;
async function windowsController(mode) {
  const files = require("node:fs"),
    path = require("node:path");
  const dir = path.join(process.env.LOCALAPPDATA, "TikControl");
  const file = path.join(
    dir,
    "connection-" +
      crypto.createHash("sha256").update(origin).digest("hex").slice(0, 20) +
      ".dpapi",
  );
  const exists = files.existsSync(file);
  let saved;
  if (exists) {
    try {
      saved = JSON.parse(
        Buffer.from(
          protectProfile(files.readFileSync(file, "ascii"), true),
          "base64",
        ).toString("utf8"),
      );
      if (saved.site !== origin) saved = null;
    } catch {
      console.error(
        "Saved profile unavailable. You can replace it after verification or forget it.",
      );
    }
  }
  const state = {
    ip: saved?.ip ?? "10.10.10.1",
    port: saved?.port ?? "443",
    user: saved?.user ?? "tikcontrol",
    ca: saved?.ca ?? "C:\\TikControl\\certificates\\TikControl-CA.crt",
    saved: !!saved,
  };
  let input = { ...state, action: 0, save: false };
  if (!mode || !saved) {
    const result = winCall(
      controllerForm,
      JSON.stringify({ ...state, exists }),
      true,
    );
    if (!result) return;
    input = JSON.parse(result);
    if (input.forget) {
      if (exists) files.unlinkSync(file);
      console.log("Saved connection removed.");
      return;
    }
    if (!mode)
      mode = [
        "",
        "--check",
        "--lab",
        "--endurance",
        "--acceptance",
        "--install-startup",
        "--remove-startup",
      ][input.action];
  }
  if (mode === "--remove-startup") return startup(true);
  if (!/^[a-z]:[\\/]/i.test(input.ca) || !/[.](crt|pem|cer)$/i.test(input.ca))
    throw Error("Choose a local certificate file.");
  const cert = files.readFileSync(input.ca);
  const profile = profileSettings(
    input,
    saved,
    origin,
    crypto.createHash("sha256").update(cert).digest("hex"),
  );
  const read = await transport(
    profile.password,
    {
      ROUTER_IP: profile.ip,
      ROUTER_PORT: profile.port,
      ROUTER_USER: profile.user,
      ROUTER_CA_FILE: profile.ca,
    },
    cert,
  );
  console.log("Checking router over HTTPS...");
  const first = await inspect(read, null);
  if (input.save && (!saved || input.password)) {
    const sealed = protectProfile(
      Buffer.from(JSON.stringify(profile)).toString("base64"),
      false,
    );
    if (!sealed) throw Error("Profile protection failed.");
    files.mkdirSync(dir, { recursive: true });
    const tmp = file + "." + crypto.randomUUID();
    files.writeFileSync(tmp, sealed, { flag: "wx", mode: 0o600 });
    files.renameSync(tmp, file);
    console.log("Verified profile saved for this Windows account.");
  }
  if (mode === "--install-startup") return startup(false);
  return runAction(mode, read, first, process.argv[3] || input.minutes || 60);
}
