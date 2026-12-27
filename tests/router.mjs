import { inspect, privateIP, poll } from "../dist/worker/router.js";
import assert from "node:assert/strict";
import test from "node:test";
const fixture = async (path) => {
  assert.match(path, /\?\.proplist=/);
  switch (path.split("?")[0]) {
    case "system/resource":
      return [
        {
          version: "7.22.1 (stable)",
          uptime: "1h",
          "board-name": "Lab",
          "cpu-load": "9",
          "total-memory": "100",
          "free-memory": "40",
        },
      ];
    case "system/identity":
      return [{ name: "Fixture" }];
    case "interface":
      return [
        {
          name: "lan",
          running: "true",
          "rx-byte": "2000000",
          "tx-byte": "1000",
        },
      ];
    case "ip/hotspot/active":
      return [{ uptime: "20s" }];
    case "queue/simple":
    case "ip/dhcp-server":
    case "ip/hotspot/user/profile":
      return [];
    default:
      throw Error("unexpected path");
  }
};
test("private target restrictions and RouterOS compatibility", async () => {
  for (const ip of [
    "127.0.0.1",
    "169.254.169.254",
    "192.168.1.256",
    "example.org",
    "8.8.8.8",
  ])
    assert.equal(privateIP(ip), false);
  assert.ok(privateIP("172.20.0.1"));
  await assert.rejects(
    inspect(async () => [{ version: "6.49" }], null),
    /RouterOS 7/,
  );
});
test("interface rates suppress resets and missing baselines", async () => {
  const first = await inspect(fixture, null, 1000);
  assert.equal(first.active, 1);
  assert.equal(first.interfaces[0].rxMbps, null);
  first.interfaces[0].rx = 1000000;
  first.interfaces[0].tx = 2000;
  const next = await inspect(fixture, first, 11000);
  assert.equal(next.interfaces[0].rxMbps, 0.8);
  assert.equal(next.interfaces[0].txMbps, null);
});
test("poll preserves last reading, redacts failures and recovers", async () => {
  const row = { id: "test", failures: 0 };
  const db = {
    router: {
      findFirst: async () => row,
      updateMany: async () => ({ count: 1 }),
      update: async ({ data }) => Object.assign(row, data),
    },
  };
  await poll(db, async () => fixture);
  const last = row.snapshot;
  assert.equal(last.identity, "Fixture");
  await poll(db, async () => {
    throw Error("mock-password-123");
  });
  assert.ok(row.problem && !row.problem.includes("mock-password-123"));
  assert.equal(row.snapshot, last);
  await poll(db, async () => fixture);
  assert.equal(row.problem, null);
});
import { transition } from "../dist/worker/router.js";
test("outage and recovery generate only one event each", () => {
  const row = { failures: 0, timeline: [] };
  for (const failed of [false, true, true, true, false, false]) {
    row.timeline = transition(row, failed);
    row.failures = failed ? row.failures + 1 : 0;
  }
  assert.deepEqual(
    row.timeline.map((t) => t.event),
    ["Recovered", "Connection failed"],
  );
});
