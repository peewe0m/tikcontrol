import test from "node:test";
import assert from "node:assert/strict";
import { sample, plan, simulate } from "../apps/web/app/planner.ts";
const input = { name: "Guest", upload: "2", download: "5", shared: "1" };
test("duplicate, conflict and invalid parameters fail closed", () => {
  assert.equal(plan(sample, "profile", input).result, "Unchanged");
  assert.equal(
    plan(sample, "profile", { ...input, shared: "2" }).result,
    "Conflict",
  );
  for (const patch of [
    { name: ";run" },
    { command: "bad" },
    { upload: "0" },
    { shared: "1.5" },
  ])
    assert.throws(() => plan(sample, "profile", { ...input, ...patch }));
  assert.throws(() => plan({ ...sample, version: "7.23" }, "profile", input));
  assert.throws(() => simulate(sample, "profile", input));
});
test("simulations isolate the baseline and verify results", () => {
  for (const [kind, values] of [
    ["profile", { ...input, name: "New" }],
    ["identity", { name: "Lab" }],
  ]) {
    const { copy, backup } = simulate(sample, kind, values);
    assert.deepEqual(backup, sample);
    assert.notDeepEqual(copy, backup);
    assert.equal(plan(copy, kind, values).result, "Unchanged");
  }
});
const queue = {
  name: "GuestLimit",
  target: "192.168.50.0/24",
  upload: "5",
  download: "10",
};
test("queue simulation preserves existing queues and rejects overlapping targets", () => {
  const { copy, backup } = simulate(sample, "queue", queue);
  assert.equal(copy.queues.length, 2);
  assert.deepEqual(backup, sample);
  assert.equal(plan(copy, "queue", queue).result, "Unchanged");
  for (const target of [
    "192.168.40.55",
    "192.168.40.0/25",
    "192.168.40.0/23",
    "192.168.40.255/32",
  ]) {
    assert.equal(
      plan(sample, "queue", { ...queue, target }).result,
      "Conflict",
    );
  }
  assert.equal(
    plan(sample, "queue", { ...queue, name: "office" }).result,
    "Conflict",
  );
  assert.equal(
    plan(sample, "queue", { ...queue, target: "192.168.41.0/24" }).result,
    "Create",
  );
});
test("queue planner blocks invalid and ambiguous targets", () => {
  for (const target of [
    "192.168.2.5/24",
    "192.168.1.300",
    "a;b",
    "0.0.0.0/0",
    "10.1.0.0/33",
    "::1",
  ])
    assert.throws(() => plan(sample, "queue", { ...queue, target }));
  const withTarget = (target) => ({
    ...sample,
    queues: [{ ...sample.queues[0], target }],
  });
  assert.throws(() => plan(withTarget("bridge1"), "queue", queue));
  assert.throws(() => plan({ ...sample, queues: undefined }, "queue", queue));
  for (const target of ["0.0.0.0/0", "10.0.0.0/8,192.168.50.1/32"])
    assert.equal(plan(withTarget(target), "queue", queue).result, "Conflict");
});
const networkInputs = {
  address: { address: "192.168.60.1/24", port: "bridge-lan" },
  dhcp: {
    network: "192.168.50.0/24",
    gateway: "192.168.50.1",
    resolver: "1.1.1.1",
  },
  dns: { primary: "1.1.1.1", secondary: "1.0.0.1" },
};
test("network simulations isolate snapshots and reach an unchanged plan", () => {
  for (const [kind, input] of Object.entries(networkInputs)) {
    const { copy, backup } = simulate(sample, kind, input);
    assert.deepEqual(backup, sample);
    assert.equal(plan(copy, kind, input).result, "Unchanged");
  }
});
test("IP preview blocks overlapping, disabled and invalid targets", () => {
  const a = networkInputs.address;
  for (const address of [
    "192.168.60.255/24",
    "192.168.60.0/24",
    "172.45.0.1/24",
    "192.168.0.1/33",
  ])
    assert.throws(() => plan(sample, "address", { ...a, address }));
  for (const address of ["192.168.50.2/24", "192.168.40.1/25"])
    assert.equal(plan(sample, "address", { ...a, address }).result, "Conflict");
  assert.throws(() => plan({ ...sample, interfaces: [] }, "address", a));
});
test("DHCP requires an aligned subnet and enabled static gateway", () => {
  const d = networkInputs.dhcp;
  for (const patch of [
    { network: "192.168.50.1/24" },
    { gateway: "192.168.50.9" },
    { resolver: "192.168.50.255" },
  ])
    assert.throws(() => plan(sample, "dhcp", { ...d, ...patch }));
  assert.throws(() =>
    plan(
      { ...sample, addresses: [{ ...sample.addresses[0], dynamic: "true" }] },
      "dhcp",
      d,
    ),
  );
  assert.equal(
    plan(
      { ...sample, networks: [{ ...d, network: "192.168.50.0/25" }] },
      "dhcp",
      d,
    ).result,
    "Conflict",
  );
});
test("DNS rejects duplicate, invalid and DoH configurations", () => {
  const d = networkInputs.dns;
  for (const secondary of [
    d.primary,
    "1.2.3.256",
    "127.0.0.1",
    "1.1.1.2/32",
    ";run",
  ])
    assert.throws(() => plan(sample, "dns", { ...d, secondary }));
  assert.throws(() =>
    plan({ ...sample, dns: { servers: "", doh: true } }, "dns", d),
  );
  assert.equal(
    plan(sample, "dns", { primary: "9.9.9.9", secondary: "" }).result,
    "Unchanged",
  );
});
