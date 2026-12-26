import test from "node:test";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3000";
test("dashboard identifies unconnected services", async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  const page = await res.text();
  for (const name of [
    "TikControl",
    "JuanFi sales",
    "MikroTik router",
    "Not connected",
  ])
    assert.ok(page.includes(name));
});
test("web proxy reports database and recent heartbeat", async () => {
  const res = await fetch(base + "/api/v1/health");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { database: true, worker: true });
});
