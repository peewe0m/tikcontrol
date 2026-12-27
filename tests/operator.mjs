import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { executeRecipe, plan, sample, simulate } = createRequire(
  import.meta.url,
)("../apps/web/public/tikcontrol-operator.txt");
const input = { port: "bridge-lan" };
test("staged firewall order, duplication and hotspot scope", () => {
  for (const [kind, args] of [
    ["filter", input],
    ["nat", { port: "wan", network: "192.168.0.0/24" }],
    [
      "hotspot",
      { name: "Example", port: "bridge-lan", serverProfile: "default" },
    ],
  ]) {
    const { copy } = simulate(sample, kind, args);
    const result = plan(copy, kind, args);
    assert.equal(result.after.disabled, "true");
    assert.equal(result.result, "Unchanged");
    assert.throws(() => plan(sample, kind, { ...args, chain: "input" }));
    if (kind !== "hotspot") {
      copy.rules[0].disabled = "false";
      const conflict = plan(copy, kind, args);
      assert.equal(conflict.result, "Conflict");
      assert.match(conflict.ordering, /#1/);
    }
  }
  assert.throws(() =>
    plan(sample, "nat", { port: "wan", network: "0.0.0.0/0" }),
  );
});
function lab(options = {}) {
  const snapshot = {
    identity: "Lab",
    version: "7.22.1",
    profiles: [],
    interfaces: ["bridge-lan"],
    rules: [],
  };
  const recipe = {
    revision: 1,
    kind: "filter",
    input,
    snapshot,
    at: Date.now(),
  };
  const calls = [],
    events = [],
    files = new Set();
  let row;
  const io = {
    id: "test",
    key: "local",
    log: (status) => events.push(status),
    confirm: async (action) => action !== options.decline,
    read: async (path) => {
      if (path.startsWith("system/resource"))
        return [{ version: snapshot.version }];
      if (path.startsWith("system/identity"))
        return [{ name: options.drift && files.size ? "Changed" : "Lab" }];
      if (path.startsWith("interface?"))
        return [{ name: input.port, disabled: "false" }];
      if (path.startsWith("file?")) {
        const name = path.split("=")[1].split("&")[0];
        return files.has(name) && !options.missing
          ? [{ name, size: "1024" }]
          : [];
      }
      if (path === "ip/firewall/filter" || path === "ip/firewall/filter/*A")
        return row ? [row] : [];
      throw Error(path);
    },
    send: async (method, path, body) => {
      calls.push([method, path]);
      if (path === "system/backup/save") {
        assert.equal(body.encryption, "aes-sha256");
        files.add(body.name + ".backup");
        return {};
      }
      if (method === "PUT") {
        row = { ...body, ".id": "*A" };
        if (options.mismatch) row.disabled = "false";
        return row;
      }
      if (method === "DELETE") row = null;
    },
  };
  return { calls, events, recipe, run: () => executeRecipe(recipe, io) };
}
test("operator verifies encrypted backup, stages a disabled filter, separately reverses and verifies", async () => {
  const t = lab();
  await t.run();
  assert.deepEqual(t.calls, [
    ["POST", "system/backup/save"],
    ["PUT", "ip/firewall/filter"],
    ["POST", "system/backup/save"],
    ["DELETE", "ip/firewall/filter/*A"],
  ]);
  assert.equal(t.events.at(-1), "restored");
});
test("declines, stale state, missing backups and drift prevent apply", async () => {
  const cancel = lab({ decline: "APPLY" });
  await cancel.run();
  assert.equal(cancel.calls.length, 0);
  for (const options of [
    { missing: true },
    { drift: true },
    { decline: "COPIED" },
    { expired: true },
    { injected: true },
  ]) {
    const t = lab(options);
    if (options.expired) t.recipe.at = 0;
    if (options.injected) t.recipe.input = { ...input, command: "bad" };
    await assert.rejects(t.run);
    assert.ok(t.calls.every(([, p]) => p === "system/backup/save"));
  }
});
test("unverified outcome and declined deletion never trigger automatic removal", async () => {
  const t = lab({ mismatch: true });
  await assert.rejects(t.run);
  assert.equal(t.calls.length, 2);
  const leave = lab({ decline: "DELETE" });
  await leave.run();
  assert.equal(leave.events.at(-1), "kept");
  assert.equal(leave.calls.length, 2);
});

for (const [kind, input] of Object.entries({
  identity: { name: "NewLab" },
  dns: { primary: "1.1.1.1", secondary: "" },
  profile: { name: "Lab", shared: "1", upload: "5", download: "10" },
  queue: {
    name: "Lab",
    target: "192.168.40.0/24",
    upload: "5",
    download: "10",
  },
  hotspot: { name: "Lab", port: "lan", serverProfile: "default" },
  nat: { network: "192.168.40.0/24", port: "lan" },
  address: { address: "192.168.40.1/24", port: "lan" },
  dhcp: {
    network: "192.168.50.0/24",
    gateway: "192.168.50.1",
    resolver: "1.1.1.1",
  },
})) {
  test("operator round trip · " + kind, async () => {
    const base = { identity: "Lab", version: "7.22.1", profiles: [] };
    const ports = { interfaces: ["lan"] };
    const net = {
      ...ports,
      addresses: [
        {
          address: "192.168.50.1/24",
          port: "lan",
          dynamic: "false",
          disabled: "false",
        },
      ],
      networks: [],
    };
    const snapshot = {
      ...base,
      ...{
        dns: { dns: { servers: "9.9.9.9", doh: false } },
        queue: { queues: [] },
        hotspot: { ...ports, servers: [], serverProfiles: ["default"] },
        nat: { ...ports, rules: [] },
        address: net,
        dhcp: net,
      }[kind],
    };
    const tables = {
      "system/resource": [{ version: base.version }],
      "system/identity": [{ name: "Lab" }],
      interface: [{ name: "lan", disabled: "false" }],
      "ip/dns": [{ servers: "9.9.9.9" }],
      "ip/address": [{ ...net.addresses[0], interface: "lan" }],
      "ip/dhcp-server/network": [],
      "ip/firewall/nat": [],
      "ip/hotspot/profile": [{ name: "default" }],
      "ip/hotspot": [],
      "ip/hotspot/user/profile": [],
      "ip/hotspot/user": [],
      "ip/hotspot/active": [],
      "queue/simple": [],
    };
    let status;
    const files = new Map();
    await executeRecipe(
      { revision: 1, kind, input, at: Date.now(), snapshot },
      {
        id: "roundtrip",
        key: "test",
        confirm: async () => true,
        log: (v) => {
          status = v;
        },
        read: async (path) => {
          if (path.startsWith("file?"))
            return files.get(path.split("=")[1].split("&")[0]) ?? [];
          const table = path.split("?")[0].split("/*")[0];
          assert.ok(Object.hasOwn(tables, table), table);
          return tables[table].filter(
            (r) => !path.includes("/*") || r[".id"] === "*B",
          );
        },
        send: async (method, path, data) => {
          if (path === "system/backup/save") {
            const name = data.name + ".backup";
            files.set(name, [{ name, size: "5000" }]);
            return;
          }
          if (method === "POST") {
            tables[path.slice(0, -4)] = [data];
            return;
          }
          if (method === "DELETE") {
            tables[path.split("/*")[0]].pop();
            return;
          }
          const row = {
            disabled: "false",
            dynamic: "false",
            ...(kind === "queue" ? { parent: "none" } : {}),
            ...data,
            ".id": "*B",
          };
          tables[path].push(row);
          return row;
        },
      },
    );
    assert.equal(status, "restored");
  });
}
