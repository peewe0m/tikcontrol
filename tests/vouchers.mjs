import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const { registry, executeRecipe, quota, payment, validatePromo } =
  createRequire(import.meta.url)("../apps/web/public/tikcontrol-operator.txt");
const promo = {
  title: "Starter",
  minutes: 60,
  mib: 10,
  profile: "Guest",
  count: 3,
  cents: 550,
};
function lab(options = {}) {
  const users = [],
    active = [],
    events = [],
    files = new Set(),
    sheets = [];
  const recipe = {
    kind: "members",
    action: "issue",
    batch: randomUUID(),
    at: Date.now(),
    revision: 1,
    version: "7.22.1",
    identity: "Lab",
    promo,
  };
  const io = {
    id: randomUUID(),
    key: "lab",
    log: (...args) => events.push(args),
    print: (html) => sheets.push(html),
    confirm: async (action) =>
      options.decline !== action &&
      (action !== "DELETE" || !!options.undo) &&
      action !== "RESTORE",
    read: async (path) => {
      if (path.startsWith("system/identity")) return [{ name: "Lab" }];
      if (path.startsWith("system/resource")) return [{ version: "7.22.1" }];
      if (path.startsWith("system/clock")) return [{ date: "2026-12-27" }];
      if (path.startsWith("file?")) {
        const name = path.split("=")[1].split("&")[0];
        return files.has(name) ? [{ name, size: "5000" }] : [];
      }
      if (path.startsWith("ip/hotspot/user/profile?"))
        return [{ name: "Guest" }];
      if (path.startsWith("ip/hotspot/active?")) return active;
      if (path.startsWith("ip/hotspot/user?")) return users;
      if (path.startsWith("ip/hotspot/user/*"))
        return users.filter(
          (u) => u[".id"] === path.split("?")[0].split("/").at(-1),
        );
      throw Error(path);
    },
    send: async (method, path, body) => {
      if (path === "system/backup/save") {
        files.add(body.name + ".backup");
        return;
      }
      if (method === "PUT") {
        assert.equal(body.password, "");
        assert.equal(body.disabled, "true");
        const user = {
          ...body,
          ".id": "*" + (users.length + 1),
          uptime: "0s",
          "bytes-in": "0",
          "bytes-out": "0",
        };
        if (options.bad) user.profile = "wrong";
        users.push(user);
        return user;
      }
      const i = users.findIndex((v) => v[".id"] === path.split("/").at(-1));
      assert.ok(i >= 0);
      if (method === "PATCH") Object.assign(users[i], body);
      else if (method === "DELETE") users.splice(i, 1);
      else throw Error(method);
    },
  };
  return {
    io,
    users,
    active,
    events,
    sheets,
    recipe,
    run: () => executeRecipe(recipe, io),
  };
}
test("quota boundaries, price in cents and promo bounds", () => {
  assert.equal(quota("1w2d3h", "219h", 0, 0), true);
  assert.equal(quota("0s", "0s", 9, 10), false);
  assert.equal(quota("0s", "0s", 10, 10), true);
  assert.equal(quota("bad", "1m", 0, 0), null);
  assert.equal(payment("9.05"), 905);
  assert.throws(() => payment("2.123"));
  for (const patch of [
    { count: 101 },
    { minutes: 0, mib: 0 },
    { title: "<x>" },
    { profile: "unknown" },
  ])
    assert.throws(() => validatePromo({ ...promo, ...patch }, ["Guest"]));
});
test("verified code-only batch prints once, redacts secrets and rejects replay", async () => {
  const t = lab();
  await t.run();
  assert.equal(t.sheets.length, 1);
  assert.equal(t.users.length, 3);
  assert.equal(new Set(t.users.map((u) => u.name)).size, 3);
  const snapshot = await registry(t.io.read);
  for (const u of t.users) {
    assert.match(u.name, /^[A-Z2-9]{16}$/);
    assert.equal(u.disabled, "false");
    assert.equal(u["limit-bytes-total"], "10485760");
    assert.ok(t.sheets[0].includes(u.name));
    assert.ok(!JSON.stringify([snapshot, t.events]).includes(u.name));
  }
  assert.equal(snapshot.members[0].voucher.cents, 550);
  await assert.rejects(t.run, /already exists/);
});
test("declined, stale and mismatched batches cannot print", async () => {
  const t = lab({ decline: "APPLY" });
  await t.run();
  assert.equal(t.users.length, 0);
  const stale = lab();
  stale.recipe.at = 0;
  await assert.rejects(stale.run);
  const bad = lab({ bad: true });
  await assert.rejects(bad.run);
  assert.equal(bad.users[0].disabled, "true");
  assert.equal(bad.sheets.length, 0);
});
test("approved reversal removes unused batch only", async () => {
  const t = lab({ undo: true });
  await t.run();
  assert.equal(t.users.length, 0);
  assert.equal(t.events.at(-1)[0], "restored");
  const busy = lab({ undo: true });
  busy.io.print = () => {
    busy.users[1].uptime = "1s";
  };
  await assert.rejects(busy.run);
  assert.equal(busy.users.length, 3);
});
test("spent voucher retirement refuses active, changed and exhausted reactivation", async () => {
  const t = lab();
  await t.run();
  const u = t.users[0];
  u.uptime = "1h";
  const member = async () => (await registry(t.io.read)).members[0];
  t.recipe.action = "retire";
  t.recipe.targets = [await member()];
  t.active.push({ user: u.name });
  await assert.rejects(t.run);
  t.active.pop();
  u.profile = "other";
  await assert.rejects(t.run);
  u.profile = "Guest";
  t.io.id = randomUUID();
  await t.run();
  assert.equal(u.disabled, "true");
  t.recipe.action = "enable";
  t.recipe.targets = [await member()];
  await assert.rejects(t.run);
});
