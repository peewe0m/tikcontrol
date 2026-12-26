import test from "node:test";
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3000";
test("public shell contains no private dashboard", async () => {
  const page = await (await fetch(base)).text();
  assert.match(page, /TikControl/);
  assert.doesNotMatch(page, /JuanFi sales/);
});
test("anonymous health check denied", async () => {
  assert.equal((await fetch(base + "/api/v1/health")).status, 401);
});
test("anonymous session only exposes setup flag", async () => {
  const state = await (await fetch(base + "/api/v1/auth")).json();
  assert.deepEqual(Object.keys(state), ["setup"]);
});
