import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { publish } from "../scripts/portal.mjs";
import { defaults } from "../apps/web/app/portal-source.ts";
test("portal deployment validates, backs up, stages and restores", async () => {
  const page = "login.html",
    path = "hotspot/" + page,
    b = Buffer.from("<html><head></head><body>$(username)</body></html>");
  const files = new Map([[path, b]]);
  const plan = {
    page,
    baseline: createHash("sha256").update(b).digest("hex"),
    theme: defaults,
    labels: [],
  };
  let fail = false;
  const client = {
    get: (k) => files.get(k),
    put: (v, k) => files.set(k, v),
    exists: (k) => files.has(k),
    rename: (a, c) => {
      if (fail && a.endsWith(".stage")) throw Error("Interrupted");
      assert.ok(!files.has(c));
      files.set(c, files.get(a));
      files.delete(a);
    },
  };
  let saved = 0;
  const run = (restore = false, yes = true) =>
    publish(
      client,
      plan,
      b,
      restore,
      () => yes,
      () => saved++,
    );
  await run(false, false);
  assert.equal(saved, 0);
  assert.equal(files.size, 1);
  await run();
  assert.match(files.get(path).toString(), /tc-portal-brand/);
  await assert.rejects(run());
  await run(true);
  assert.ok(files.get(path).equals(b));
  fail = true;
  await assert.rejects(run());
  assert.ok(files.get(path).equals(b));
  assert.equal(saved, 3);
});
