import test from "node:test";
import assert from "node:assert/strict";
import { verifyGCash } from "../dist/api/payments.js";
test("PayMongo accepts only matching live paid PHP GCash transactions", async () => {
  const reference = "pay_example12345";
  const verify = (patch) =>
    verifyGCash(reference, 25000, "sk_live_dummy", async (url, init) => {
      assert.equal(url, "https://api.paymongo.com/v1/payments/" + reference);
      assert.equal(init.redirect, "error");
      return {
        ok: true,
        json: async () => ({
          data: {
            id: reference,
            type: "payment",
            attributes: {
              source: { type: "gcash" },
              currency: "PHP",
              amount: 25000,
              status: "paid",
              amount_refunded: 0,
              livemode: true,
              ...patch,
            },
          },
        }),
      };
    });
  await verify({});
  for (const patch of [
    { status: "pending" },
    { livemode: false },
    { currency: "USD" },
    { source: { type: "card" } },
    { amount: 25100 },
    { amount_refunded: 1 },
  ])
    await assert.rejects(verify(patch));
  await assert.rejects(verifyGCash(reference, 25000, ""));
});
import { ledger } from "../scripts/gcash-lab.mjs";
import { DatabaseSync } from "node:sqlite";
test("sandbox credits a matching test checkout once and rejects payment reuse", () => {
  const db = new DatabaseSync(":memory:"),
    l = ledger(db);
  l.create("one", "cs_a");
  l.create("two", "cs_b");
  const attributes = {
    livemode: false,
    status: "paid",
    currency: "PHP",
    amount: 10000,
    amount_refunded: 0,
    source: { type: "gcash" },
  };
  const data = {
    id: "cs_a",
    type: "checkout_session",
    attributes: {
      reference_number: "one",
      livemode: false,
      payments: [{ id: "pay_1", type: "payment", attributes }],
    },
  };
  for (const patch of [
    { status: "pending" },
    { livemode: true },
    { amount: 500 },
    { amount_refunded: 1 },
  ]) {
    const copy = structuredClone(data);
    Object.assign(copy.attributes.payments[0].attributes, patch);
    assert.throws(() => l.confirm("cs_a", copy));
  }
  assert.equal(l.confirm("cs_a", data), 1);
  assert.equal(l.confirm("cs_a", data), 0);
  data.id = "cs_b";
  data.attributes.reference_number = "two";
  assert.throws(() => l.confirm("cs_b", data));
  assert.equal(
    db.prepare("SELECT sum(minutes) AS total FROM orders").get().total,
    60,
  );
  db.close();
});
import { seal, unseal, unused } from "../dist/api/checkout.js";
import { randomBytes } from "node:crypto";
test("encrypted voucher binds to one checkout and requires unused time", async () => {
  const key = randomBytes(32),
    code = "ABCDEFGHJKLMNPQR",
    sealed = seal(key, "one", code);
  assert.equal(unseal(key, { id: "one", sealed }), code);
  assert.throws(() => unseal(key, { id: "two", sealed }));
  const u = {
    name: code,
    disabled: "false",
    "limit-uptime": "1h",
    comment: "TC9:12345678-1234-1234-1234-123456789012:1:10000",
    uptime: "0s",
    "bytes-in": "0",
    "bytes-out": "0",
  };
  const read = async (p) =>
    p.startsWith("system")
      ? [{ name: "Lab" }]
      : p.includes("active")
        ? []
        : [u];
  assert.deepEqual(await unused(read, "Lab", code), {
    cents: 10000,
    minutes: 60,
  });
  u.uptime = "1m";
  await assert.rejects(unused(read, "Lab", code));
});
