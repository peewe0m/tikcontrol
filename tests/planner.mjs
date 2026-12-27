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
