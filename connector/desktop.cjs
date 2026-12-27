// Appended after the compiled read-only RouterOS adapter.
const http = require("node:http");
const crypto = require("node:crypto");
const { createInterface } = require("node:readline/promises");
const origin = "__TIKCONTROL_ORIGIN__";
async function startLocal() {
  if (
    !/^https:\/\/[a-zA-Z0-9.-]+(:\d+)?$|^http:\/\/(localhost|127\.0\.0\.1):3000$/.test(
      origin,
    )
  )
    throw Error("Download the connector from your TikControl workspace.");
  console.log("TikControl | Read-only Windows connector\nDashboard: " + origin);
  if (!process.stdin.isTTY) throw Error("Run in an interactive terminal.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (name, value) =>
    (await rl.question(name + " [" + value + "]: ")).trim() || value;
  process.env.ROUTER_IP = await ask("Router address", "10.10.10.1");
  process.env.ROUTER_PORT = await ask("HTTPS port", "443");
  process.env.ROUTER_USER = await ask("Read-only username", "tikcontrol");
  process.env.ROUTER_CA_FILE = await ask(
    "Public CA certificate",
    "C:\\TikControl\\certificates\\TikControl-CA.crt",
  );
  process.stdout.write("Router password (hidden): ");
  const silent = new (require("node:stream").Writable)({
    write(chunk, encoding, done) {
      done();
    },
  });
  rl.close();
  const hidden = createInterface({
    input: process.stdin,
    output: silent,
    terminal: true,
  });
  let password;
  try {
    password = await hidden.question("");
  } finally {
    hidden.close();
    console.log();
  }
  if (!password) throw Error("Password required.");
  const read = await transport(password);
  console.log("Testing HTTPS access…");
  const first = await inspect(read, null);
  console.log(
    "Connected to " + first.model + " running RouterOS " + first.version,
  );
  const code = crypto.randomInt(10000000, 100000000).toString();
  const bridge = createBridge(origin, code, first, read);
  bridge.on("error", () => {
    console.error("Port 47831 unavailable. Close the previous connector.");
    process.exitCode = 1;
  });
  bridge.listen(47831, "127.0.0.1", () =>
    console.log(
      "Pairing code (5 minutes): " +
        code +
        "\nLeave this window open. Press Ctrl+C to stop.",
    ),
  );
}
function createBridge(site, code, first, read) {
  let salesRequest, lastSales;
  const expiry = Date.now() + 300000;
  let token = "",
    attempts = 0,
    last = first,
    pending,
    sent = false;
  return http.createServer(async (req, res) => {
    const finish = (status, data = {}) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (req.headers.host !== "127.0.0.1:47831" || req.headers.origin !== site)
      return finish(403);
    res.setHeader("Access-Control-Allow-Origin", site);
    res.setHeader("Access-Control-Allow-Methods", "POST, GET");
    res.setHeader("Access-Control-Allow-Headers", "X-Tik-Local");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    if (req.method === "OPTIONS") return finish(200);
    const proof = req.headers["x-tik-local"];
    if (req.method === "POST" && req.url === "/pair") {
      if (!code || token) return finish(409);
      if (Date.now() > expiry) {
        console.log("Pairing code expired. Restart the connector.");
        return finish(410);
      }
      if (++attempts > 5) return finish(429);
      if (proof !== code) {
        console.log("Pairing code did not match.");
        return finish(401);
      }
      console.log(
        "Pairing accepted. Waiting for the dashboard to request readings.",
      );
      token = crypto.randomBytes(32).toString("hex");
      return finish(200, { token });
    }
    if (!token || proof !== token) return finish(403);
    if (req.url === "/disconnect" && req.method === "POST") {
      token = "";
      code = null;
      const server = req.socket.server;
      res.on("finish", () => server.close());
      return finish(200);
    }
    if (
      req.method === "GET" &&
      (req.url === "/network" || req.url === "/dns")
    ) {
      try {
        const [resources, identities] = await Promise.all([
          read("system/resource?.proplist=version"),
          read("system/identity?.proplist=name"),
        ]);
        if (resources.length !== 1 || identities.length !== 1)
          return finish(503);
        const meta = {
          version: resources[0].version,
          identity: identities[0].name,
          profiles: [],
        };
        if (req.url === "/dns") {
          const rows = await read("ip/dns?.proplist=servers,use-doh-server");
          if (rows.length !== 1 || typeof rows[0].servers !== "string")
            return finish(503);
          return finish(200, {
            ...meta,
            dns: {
              servers: rows[0].servers,
              doh: Boolean(rows[0]["use-doh-server"]),
            },
          });
        }
        const [ports, addresses, networks] = await Promise.all([
          read("interface?.proplist=name,disabled"),
          read("ip/address?.proplist=address,interface,disabled,dynamic"),
          read("ip/dhcp-server/network?.proplist=address,gateway,dns-server"),
        ]);
        return finish(200, {
          ...meta,
          interfaces: ports
            .filter((p) => p.disabled === "false")
            .map((p) => p.name),
          addresses: addresses.map((a) => ({
            address: a.address,
            port: a.interface,
            disabled: a.disabled,
            dynamic: a.dynamic,
          })),
          networks: networks.map((n) => ({
            network: n.address,
            gateway: n.gateway,
            resolver: n["dns-server"],
          })),
        });
      } catch {
        return finish(503);
      }
    }
    if (
      req.method === "GET" &&
      (req.url === "/configuration" || req.url === "/queues")
    ) {
      try {
        const queueMode = req.url === "/queues";
        const [resources, identities, rows] = await Promise.all([
          read("system/resource?.proplist=version"),
          read("system/identity?.proplist=name"),
          read(
            queueMode
              ? "queue/simple?.proplist=name,target,max-limit,parent,disabled,dynamic"
              : "ip/hotspot/user/profile?.proplist=name,rate-limit,shared-users",
          ),
        ]);
        if (resources.length !== 1 || identities.length !== 1)
          return finish(503);
        return finish(200, {
          version: resources[0].version,
          identity: identities[0].name,
          queues: queueMode
            ? rows.map((row) => ({
                name: row.name,
                target: row.target,
                limit: row["max-limit"],
                parent: row.parent,
                disabled: row.disabled,
                dynamic: row.dynamic,
              }))
            : undefined,
          profiles: queueMode
            ? []
            : rows.map((row) => ({
                name: row.name,
                rate: row["rate-limit"] ?? "",
                shared: row["shared-users"],
              })),
        });
      } catch {
        return finish(503);
      }
    }
    if (req.method === "GET" && req.url === "/sales") {
      try {
        if (!lastSales || Date.now() - lastSales.readAt >= 30000) {
          salesRequest ??= readSales(read)
            .then((result) => (lastSales = result))
            .finally(() => (salesRequest = undefined));
          await salesRequest;
        }
        return finish(200, lastSales);
      } catch {
        return finish(503);
      }
    }
    if (req.method !== "GET" || req.url !== "/reading") return finish(404);
    try {
      if (Date.now() - last.time > 12000) {
        pending ??= inspect(read, last)
          .then((next) => (last = next))
          .finally(() => (pending = undefined));
        await pending;
      }
      if (!sent) {
        console.log("Dashboard connected. Sending router readings.");
        sent = true;
      }
      return finish(200, last);
    } catch {
      return finish(503);
    }
  });
}
if (require.main === module)
  startLocal().catch((e) => {
    console.error("Connection failed:", e.code || e.message);
    process.exitCode = 1;
  });

module.exports.createBridge = createBridge;
