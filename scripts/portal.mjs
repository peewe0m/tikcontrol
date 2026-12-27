import Sftp from "ssh2-sftp-client";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isIPv4 } from "node:net";
import { pathToFileURL } from "node:url";
import { createInterface } from "node:readline/promises";
import { inspectPage, renderPage } from "../apps/web/app/portal-source.ts";
const hash = (b) => createHash("sha256").update(b).digest("hex");
function check(ok, message) {
  if (!ok) throw Error(message);
}
export async function publish(sftp, plan, original, restore, approve, backup) {
  const { page, baseline, theme, labels } = plan;
  check(
    ["login.html", "status.html"].includes(page) &&
      original.length <= 1000000 &&
      hash(original) === baseline,
    "Wrong page or original backup",
  );
  check(
    Array.isArray(labels) &&
      labels.every((s) => typeof s === "string" && s.length <= 100) &&
      ["title", "message", "background", "accent", "logo"].every(
        (k) => typeof theme[k] === "string",
      ),
    "Invalid edit",
  );
  const edited = Buffer.from(
    renderPage(
      inspectPage(
        new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(
          original,
        ),
      ),
      theme,
      labels,
    ),
  );
  check(edited.length <= 1500000, "Edited page too large");
  const before = restore ? edited : original,
    after = restore ? original : edited;
  const target = "hotspot/" + page,
    id = "tc-" + randomUUID(),
    stage = id + ".stage",
    saved = id + ".previous";
  const matches = async (file, expected) =>
    check(expected.equals(await sftp.get(file)), "File mismatch: " + file);
  await matches(target, before);
  if (
    !(await approve({
      target,
      restore,
      old: hash(before),
      next: hash(after),
      saved,
      title: theme.title,
      message: theme.message,
      labels,
    }))
  )
    return "Cancelled";
  await backup(saved, before);
  await sftp.put(after, stage);
  await matches(stage, after);
  await matches(target, before);
  await sftp.rename(target, saved);
  try {
    await matches(saved, before);
    await sftp.rename(stage, target);
  } catch (e) {
    if (!(await sftp.exists(target))) await sftp.rename(saved, target);
    throw e;
  }
  await matches(target, after);
  return "Verified " + target + ". Prior copy retained at " + saved;
}
async function main() {
  const [mode, planPath, originalPath] = process.argv.slice(2);
  const {
    PORTAL_HOST: host,
    PORTAL_USER: username,
    PORTAL_KEY_FILE: key,
    PORTAL_HOST_SHA256: pin,
  } = process.env;
  check(
    ["apply", "restore"].includes(mode) &&
      process.stdin.isTTY &&
      isIPv4(host) &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) &&
      username &&
      key &&
      /^[a-f0-9]{64}$/.test(pin),
    "Check mode, private host, username, SSH key and trusted SHA-256 host fingerprint (hex)",
  );
  const sftp = new Sftp(),
    rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    await sftp.connect({
      host,
      username,
      privateKey: await readFile(key),
      hostHash: "sha256",
      hostVerifier: (h) => h === pin,
      readyTimeout: 10000,
    });
    const dir = join(homedir(), ".tikcontrol", "portal");
    await mkdir(dir, { recursive: true, mode: 0o700 });
    console.log(
      await publish(
        sftp,
        JSON.parse(await readFile(planPath, "utf8")),
        await readFile(originalPath),
        mode === "restore",
        async (summary) => {
          console.log(JSON.stringify({ host, ...summary }, null, 2));
          const phrase = mode + " " + host;
          return (
            (await rl.question(
              "Type " + phrase + " to confirm, or Enter to cancel: ",
            )) === phrase
          );
        },
        async (name, data) => {
          const file = join(dir, name);
          await writeFile(file, data, { flag: "wx", mode: 0o600 });
          check(
            data.equals(await readFile(file)),
            "Local backup verification failed",
          );
          console.log("Backup", file);
        },
      ),
    );
  } finally {
    rl.close();
    await sftp.end();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error("Stopped. Inspect copies before retrying.", e.message);
    process.exitCode = 1;
  });
