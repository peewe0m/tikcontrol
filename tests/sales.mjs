import test from "node:test";
import assert from "node:assert/strict";
import { parseState, readSales } from "../connector/sales.cjs";
const source =
  "V1,12345,2026-12-27,105712,2026-12,2026,125,550,775,1200,1200,22,33,44,55,2026-12-01";
const name = "JF-Sales-Lab-State-V1";
function mock(
  date = "2026-12-27",
  value = source,
  names = [name, name, "private", "JF-Sales-Test-State-V1"],
) {
  return async (path) => {
    if (path.startsWith("system/clock")) return [{ date }];
    if (path === "system/script?.proplist=name")
      return names.map((name) => ({ name }));
    assert.equal(path, "system/script?name=" + name + "&.proplist=name,source");
    return [{ name, source: value }];
  };
}
test("repeat snapshots only count each device once", async () => {
  for (let i = 0; i < 2; i++) {
    const r = await readSales(mock());
    assert.deepEqual(r.totals, ["125", "550", "775", "1200"]);
    assert.equal(r.devices.length, 1);
    assert.deepEqual(r.devices[0].unallocated, [22, 33, 44, 55]);
    assert.ok(!JSON.stringify(r).includes(source));
  }
});
test("missing, malformed and stale counters suppress totals", async () => {
  for (const read of [
    mock("2026-12-28"),
    mock(undefined, "invalid"),
    mock(undefined, source, []),
  ])
    assert.equal((await readSales(read)).totals, null);
  for (const value of [
    source.replace("125", "-125"),
    source.replace("12-27", "02-30"),
    source + "!",
  ])
    assert.throws(() => parseState(value));
});
