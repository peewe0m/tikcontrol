// Standalone terminal entry point. No HTTP listener or browser write route.
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual: equal } = require("node:util");
const routes = {
  profile: [
    "/configuration",
    "ip/hotspot/user/profile",
    (v) => ({ name: v.name, "rate-limit": v.rate, "shared-users": v.shared }),
  ],
  identity: ["/configuration", "system/identity", (v) => ({ name: v })],
  dns: ["/dns", "ip/dns", (v) => ({ servers: v.servers })],
  address: [
    "/network",
    "ip/address",
    (v) => ({ address: v.address, interface: v.port }),
  ],
  dhcp: [
    "/network",
    "ip/dhcp-server/network",
    (v) => ({
      address: v.network,
      gateway: v.gateway,
      "dns-server": v.resolver,
    }),
  ],
  queue: [
    "/queues",
    "queue/simple",
    (v) => ({ name: v.name, target: v.target, "max-limit": v.limit }),
  ],
  hotspot: [
    "/hotspot",
    "ip/hotspot",
    (v) => ({
      name: v.name,
      interface: v.port,
      profile: v.serverProfile,
      disabled: "true",
    }),
  ],
  filter: [
    "/filter",
    "ip/firewall/filter",
    (v) => ({
      chain: "forward",
      action: "drop",
      "connection-state": "invalid",
      "in-interface": v.port,
      disabled: "true",
    }),
  ],
  nat: [
    "/nat",
    "ip/firewall/nat",
    (v) => ({
      chain: "srcnat",
      action: "masquerade",
      "out-interface": v.port,
      "src-address": v.source,
      disabled: "true",
    }),
  ],
};
function ensure(ok, message) {
  if (!ok) throw Error(message);
}
const normalized = (v) => JSON.parse(JSON.stringify(v));
async function checkedBackup(io, marker, suffix) {
  const name = marker + suffix;
  const file = "file?name=" + name + ".backup&.proplist=name,size";
  ensure((await io.read(file)).length === 0, "Backup filename in use.");
  io.log("backup-started", { name });
  await io.send("POST", "system/backup/save", {
    name,
    password: io.key,
    encryption: "aes-sha256",
    "dont-encrypt": "false",
  });
  const rows = await io.read(file);
  ensure(
    rows.length === 1 &&
      rows[0].name === name + ".backup" &&
      /^\d+$/.test(rows[0].size) &&
      +rows[0].size > 0,
    "Backup file not confirmed.",
  );
  io.log("backup-present", { name: rows[0].name, size: rows[0].size });
  ensure(
    await io.confirm("COPIED", {
      file: rows[0].name,
      size: rows[0].size,
      instruction:
        "Download this encrypted backup in WinBox and compare the byte count before continuing.",
    }),
    "Backup copy not confirmed.",
  );
}

async function executeRecipe(recipe, io) {
  if (recipe.kind === "members") return memberJob(recipe, io);
  const { kind, input, at, snapshot } = recipe;
  ensure(
    recipe.revision === 1 &&
      Object.hasOwn(routes, kind) &&
      typeof kind === "string" &&
      input &&
      Object.getPrototypeOf(input) === Object.prototype,
    "Invalid recipe",
  );
  const [url, menu, fields] = routes[kind];
  const inspectNow = async () =>
    normalized(await configurationRead(io.read, url));
  const checkTime = () =>
    ensure(
      Number.isSafeInteger(at) && at <= Date.now() && Date.now() - at < 600000,
      "Plan expired. Inspect again.",
    );
  checkTime();
  const baseline = await inspectNow();
  ensure(equal(snapshot, baseline), "Router state changed.");
  const diff = plan(baseline, kind, input);
  const expected = normalized(simulate(baseline, kind, input).copy);
  const add = diff.result === "Create";
  const marker = "TikControl-" + io.id;
  const body = fields(diff.after);
  if (add) body.comment = marker;
  const summary = {
    identity: baseline.identity,
    version: baseline.version,
    kind,
    revision: 1,
    diff,
    risk: exports.templates[kind].risk,
    prerequisite:
      "Isolated lab only. Verify independent console access, backup space, router identity and no concurrent operators before confirming.",
  };
  io.log("review", summary);
  if (!(await io.confirm("APPLY", summary))) return io.log("cancelled");
  checkTime();
  ensure(equal(await inspectNow(), baseline), "Approval invalidated.");
  const backup = (suffix) => checkedBackup(io, marker, suffix);
  await backup("-before");
  checkTime();
  ensure(equal(await inspectNow(), baseline), "State changed during backup.");
  io.log("applying", { menu, body });
  const response = await io.send(
    add ? "PUT" : "POST",
    add ? menu : menu + "/set",
    body,
  );
  let id, created;
  async function readCreated() {
    const rows = await io.read(menu + "/" + id);
    ensure(
      rows.length === 1 && rows[0][".id"] === id && rows[0].comment === marker,
      "Created resource identity unclear.",
    );
    const { bytes, packets, ...stable } = rows[0];
    return stable;
  }
  if (add) {
    id = response?.[".id"];
    ensure(
      typeof id === "string" && /^\*[0-9a-f]+$/i.test(id),
      "Missing created ID. Inspect manually.",
    );
    created = await readCreated();
    ensure(
      Object.entries(body).every(([k, v]) => created[k] === v),
      "Created fields differ. Inspect manually.",
    );
  }
  ensure(
    equal(await inspectNow(), expected),
    "Post-check differs. Inspect manually.",
  );
  io.log("verified", { menu, id });
  const undo = add
    ? { deleteId: id, menu, createdFields: body }
    : { menu, restore: fields(diff.before) };
  if (!(await io.confirm(add ? "DELETE" : "RESTORE", undo)))
    return io.log("kept");
  async function safeUndo() {
    ensure(
      equal(await inspectNow(), expected),
      "State changed. Reversal blocked.",
    );
    if (!add) return;
    ensure(
      equal(await readCreated(), created),
      "Object changed. Reversal blocked.",
    );
    if (kind === "profile") {
      for (const endpoint of ["ip/hotspot/user", "ip/hotspot/user/profile"]) {
        const field = endpoint.endsWith("/user") ? "profile" : "name";
        const refs = await io.read(endpoint + "?.proplist=" + field);
        ensure(
          endpoint.endsWith("/user")
            ? refs.every((r) => r.profile && r.profile !== body.name)
            : refs.filter((r) => r.name === body.name).length === 1,
          "Profile references unclear.",
        );
      }
      ensure(
        (await io.read("ip/hotspot/active?.proplist=.id")).length === 0,
        "Active sessions. Review profile references manually.",
      );
    }
    if (kind === "queue")
      ensure(
        (await io.read("queue/simple?.proplist=parent")).every(
          (r) => r.parent && r.parent !== body.name,
        ),
        "Queue has possible children.",
      );
  }
  await safeUndo();
  await backup("-rollback");
  await safeUndo();
  io.log("reversing", undo);
  if (add) await io.send("DELETE", menu + "/" + id);
  else await io.send("POST", menu + "/set", undo.restore);
  ensure(equal(await inspectNow(), baseline), "Rollback not verified.");
  io.log("restored");
}
module.exports.executeRecipe = executeRecipe;

async function prompt(label, secret = false) {
  process.stdout.write(label + " ");
  const output = secret
    ? new (require("node:stream").Writable)({
        write(c, e, done) {
          done();
        },
      })
    : process.stdout;
  const rl = require("node:readline/promises").createInterface({
    input: process.stdin,
    output,
    terminal: true,
  });
  try {
    return await rl.question("");
  } finally {
    rl.close();
    if (secret) console.log();
  }
}
function sender(password, ca) {
  const { ROUTER_IP: host, ROUTER_USER: user, ROUTER_PORT: port } = process.env;
  return (method, endpoint, data) =>
    new Promise((resolve, reject) => {
      const req = require("node:https").request(
        {
          host,
          port,
          method,
          ca,
          rejectUnauthorized: true,
          auth: user + ":" + password,
          path: "/rest/" + endpoint,
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(30000),
        },
        (res) => {
          let text = "";
          res.on("error", reject);
          res.on("data", (chunk) => {
            text += chunk;
            if (text.length > 1000000) res.destroy(Error("Large response"));
          });
          res.on("end", () => {
            if (res.statusCode < 200 || res.statusCode >= 300)
              return reject(Error("Router returned HTTP " + res.statusCode));
            try {
              resolve(text ? JSON.parse(text) : {});
            } catch {
              reject(Error("Invalid response"));
            }
          });
        },
      );
      req.on("error", reject);
      req.end(data ? JSON.stringify(data) : undefined);
    });
}
async function main() {
  const verify = process.argv[2] === "--verify-restored";
  ensure(
    process.stdin.isTTY &&
      process.stdout.isTTY &&
      process.argv.length === (verify ? 4 : 3),
    "Run interactively with one plan JSON file.",
  );
  if (process.argv[2] === "--history") {
    const folder = path.join(os.homedir(), ".tikcontrol");
    if (!fs.existsSync(folder)) return console.log("No local jobs.");
    const jobs = fs
      .readdirSync(folder)
      .filter((n) => /^[0-9a-f-]{36}\.jsonl$/.test(n))
      .map((n) => {
        try {
          const last = JSON.parse(
            fs
              .readFileSync(path.join(folder, n), "utf8")
              .trim()
              .split("\n")
              .at(-1),
          );
          return {
            file: n,
            time: last.time,
            status: last.status,
            review: !["restored", "kept", "cancelled"].includes(last.status),
          };
        } catch {
          return { file: n, status: "Unreadable", review: true };
        }
      });
    console.table(jobs);
    return;
  }
  const recipe = JSON.parse(
    fs.readFileSync(process.argv[verify ? 3 : 2], "utf8"),
  );
  const host = (process.env.ROUTER_IP =
    (await prompt("Private router IP [10.10.10.1]")).trim() || "10.10.10.1");
  ensure(privateIP(host), "Private IPv4 required.");
  process.env.ROUTER_PORT = (await prompt("HTTPS port [443]")).trim() || "443";
  const actor = (process.env.ROUTER_USER = (
    await prompt("Separate operator username")
  ).trim());
  ensure(actor && !actor.includes(":"), "Operator required.");
  const file = (process.env.ROUTER_CA_FILE =
    (
      await prompt("CA file [C:\\TikControl\\certificates\\TikControl-CA.crt]")
    ).trim() || "C:\\TikControl\\certificates\\TikControl-CA.crt");
  const password = await prompt("Operator password (hidden)", true);
  const read = await transport(password);
  if (verify) {
    ensure(
      recipe.revision === 1 &&
        typeof recipe.kind === "string" &&
        Object.hasOwn(routes, recipe.kind),
      "Unsupported plan",
    );
    const current = normalized(
      await configurationRead(read, routes[recipe.kind][0]),
    );
    ensure(
      equal(recipe.snapshot, current),
      "Current reading differs from the plan baseline. Review in WinBox.",
    );
    console.log("Read-only comparison passed for", recipe.kind, "only.");
    return;
  }
  const send = sender(password, fs.readFileSync(file));
  const key = await prompt(
    "New backup passphrase (hidden, store securely)",
    true,
  );
  ensure(
    key.length >= 16 &&
      key !== password &&
      key === (await prompt("Repeat backup passphrase", true)),
    "Use a distinct matching passphrase of at least 16 characters.",
  );
  const id = randomUUID();
  const dir = path.join(os.homedir(), ".tikcontrol");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = path.join(dir, host + ".lock");
  const handle = fs.openSync(lock, "wx", 0o600);
  const audit = path.join(dir, id + ".jsonl");
  console.log("Private audit log", audit);
  const log = (status, details) => {
    console.log(status);
    fs.appendFileSync(
      audit,
      JSON.stringify({
        id,
        host,
        actor,
        time: new Date().toISOString(),
        status,
        details,
      }) + "\n",
      { mode: 0o600, flush: true },
    );
  };
  async function confirm(action, details) {
    console.log(JSON.stringify({ host, actor, ...details }, null, 2));
    if (action === "COPIED") {
      const file = (await prompt("Full local path to the downloaded backup:"))
        .trim()
        .replace(/^"|"$/g, "");
      const stat = fs.lstatSync(file);
      ensure(
        stat.isFile() &&
          path.basename(file) === details.file &&
          stat.size === Number(details.size),
        "Backup name or size mismatch.",
      );
      const hash = require("node:crypto").createHash("sha256");
      for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
      log("local-copy-checked", {
        file: details.file,
        size: stat.size,
        sha256: hash.digest("hex"),
      });
    }
    const phrase = action + " " + host + " " + id.slice(0, 6);
    return (
      (await prompt("Type " + phrase + " to confirm, or Enter to decline:")) ===
      phrase
    );
  }
  let uncertain = false;
  try {
    await executeRecipe(recipe, {
      id,
      read,
      print: (html) => {
        const file = path.join(dir, id + ".html");
        fs.writeFileSync(file, html, { flag: "wx", mode: 0o600 });
        console.log("Open locally and print with Ctrl+P:", file);
      },
      key,
      confirm,
      log,
      send: async (...args) => {
        uncertain = true;
        return send(...args);
      },
    });
    uncertain = false;
  } catch (e) {
    log(uncertain ? "unknown-review-required" : "blocked");
    throw e;
  } finally {
    fs.closeSync(handle);
    if (!uncertain) fs.unlinkSync(lock);
    else
      console.error(
        "Do not retry. Check the audit log, router and backups before removing",
        lock,
      );
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error("Stopped.", e.code || e.message);
    process.exitCode = 1;
  });
