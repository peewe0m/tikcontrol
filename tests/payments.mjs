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
