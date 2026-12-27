import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:https";
import { networkInterfaces } from "node:os";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { once } from "node:events";
const adapter = createRequire(import.meta.url)(
  "../apps/web/public/tikcontrol-connector.txt",
);
function table(path) {
  switch (path.split("?")[0]) {
    case "system/resource":
      return {
        "board-name": "RB4011iGS+",
        version: "7.22.1 (stable)",
        uptime: "18d",
        "total-memory": "2000",
        "free-memory": "1500",
        "cpu-load": "1",
      };
    case "system/identity":
      return { name: "redacted-lab" };
    case "system/clock":
      return { date: "2026-12-27" };
    case "interface":
      return [
        {
          name: "ether1",
          disabled: "false",
          running: "true",
          "rx-byte": "5",
          "tx-byte": "7",
        },
      ];
    case "ip/hotspot/user/profile":
      return [{ name: "default", "shared-users": "1" }];
    case "ip/dns":
      return { servers: "1.1.1.1" };
    case "system/script":
      return [
        {
          name: "JF-Sales-Lab-State-V1",
          source:
            "V1,12345,2026-12-27,105712,2026-12,2026,125,550,775,1200,1200,22,33,44,55,2026-12-01",
        },
      ];
    default:
      return [];
  }
}
test("read-only bundle excludes operator and contains diagnostic failures", async () => {
  assert.equal(adapter.executeRecipe, undefined);
  const report = await adapter.readiness(async (p) => {
    throw Error("sensitive");
  });
  assert.deepEqual([...new Set(Object.values(report))], ["unavailable"]);
});
test("verified HTTPS RouterOS fixture accepts only reads and rejects untrusted TLS", async (t) => {
  const host = Object.values(networkInterfaces())
    .flat()
    .find((n) => !n.internal && adapter.privateIP(n.address))?.address;
  if (!host) return t.skip("Private local IPv4 required");
  const dir = mkdtempSync("test-tls-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=lab",
        "-addext",
        "subjectAltName=IP:" + host,
        "-keyout",
        dir + "/lab.key",
        "-out",
        dir + "/lab.pem",
      ],
      { stdio: "ignore" },
    );
  } catch (e) {
    if (e.code === "ENOENT") return t.skip("OpenSSL required");
    throw e;
  }
  const server = createServer(
    {
      key: readFileSync(dir + "/lab.key"),
      cert: readFileSync(dir + "/lab.pem"),
    },
    (req, res) => {
      assert.equal(req.method, "GET");
      assert.ok(req.url.startsWith("/rest/"));
      if (
        req.headers.authorization !==
        "Basic " + Buffer.from("fixture:fixture").toString("base64")
      )
        res.writeHead(401);
      res.end(JSON.stringify(table(req.url.slice(6))));
    },
  );
  server.listen(0, host);
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  Object.assign(process.env, {
    ROUTER_IP: host,
    ROUTER_PORT: String(server.address().port),
    ROUTER_USER: "fixture",
    ROUTER_CA_FILE: "",
  });
  await assert.rejects((await adapter.transport("fixture"))("system/resource"));
  process.env.ROUTER_CA_FILE = dir + "/lab.pem";
  await assert.rejects(
    (await adapter.transport("wrong"))("system/resource"),
    /denied/,
  );
  const report = await adapter.readiness(await adapter.transport("fixture"));
  assert.equal(Object.keys(report).length, 10);
  assert.deepEqual([...new Set(Object.values(report))], ["pass"]);
});
test("lab compares the selected coin delta and the same unused voucher", () => {
  const snapshot = {
    sales: {
      today: "2026-12-27",
      totals: ["100"],
      devices: [{ device: "A", amounts: [100] }],
    },
    users: {
      identity: "Lab",
      members: [
        {
          voucher: { batch: "test", index: 1 },
          stamp: "same",
          active: 0,
          uptime: "0s",
          bytes: 0,
        },
      ],
    },
  };
  const after = structuredClone(snapshot);
  after.sales.devices[0].amounts[0] += 500;
  after.users.members[0].active = 1;
  assert.deepEqual(adapter.compareLab(snapshot, after, "A", 500, "test", 1), {
    coinDelta: true,
    voucherStarted: true,
  });
  after.users.members[0].stamp = "changed";
  assert.equal(
    adapter.compareLab(snapshot, after, "A", 500, "test", 1).voucherStarted,
    false,
  );
  after.sales.today = "2026-12-28";
  assert.throws(() => adapter.compareLab(snapshot, after, "A", 500, "test", 1));
});
