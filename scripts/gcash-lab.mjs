// Isolated test-mode checkout. Never credits a production account or router.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { join } from "node:path";
export function ledger(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, checkout TEXT UNIQUE, payment TEXT UNIQUE, minutes INTEGER DEFAULT 0)",
  );
  return {
    create(id, checkout) {
      db.prepare("INSERT INTO orders(id,checkout) VALUES(?,?)").run(
        id,
        checkout,
      );
    },
    confirm(checkout, data) {
      const order = db
        .prepare("SELECT * FROM orders WHERE checkout=?")
        .get(checkout);
      const a = data?.attributes,
        p = a?.payments?.[0],
        paid = p?.attributes;
      if (
        !order ||
        data.id !== checkout ||
        data.type !== "checkout_session" ||
        a.livemode !== false ||
        a.reference_number !== order.id ||
        a.payments?.length !== 1 ||
        !/^pay_[A-Za-z0-9]+$/.test(p?.id || "") ||
        p.type !== "payment" ||
        paid?.livemode !== false ||
        paid.status !== "paid" ||
        paid.currency !== "PHP" ||
        paid.amount !== 10000 ||
        paid.source?.type !== "gcash" ||
        paid.amount_refunded !== 0 ||
        paid.refunded_at ||
        paid.refunds?.length
      )
        throw Error("Unconfirmed test payment");
      if (order.payment && order.payment !== p.id)
        throw Error("Conflicting test payment");
      return db
        .prepare(
          "UPDATE orders SET payment=?, minutes=60 WHERE checkout=? AND payment IS NULL",
        )
        .run(p.id, checkout).changes;
    },
  };
}
async function main() {
  const key = process.env.PAYMONGO_TEST_KEY;
  if (!/^sk_test_[a-zA-Z0-9]+$/.test(key || ""))
    throw Error("Set a PayMongo test secret only");
  const checkout = process.argv[2];
  if (checkout !== "create" && !/^cs_[a-zA-Z0-9]+$/.test(checkout))
    throw Error("Supply create or the saved checkout ID");
  const orders = ledger(
    new DatabaseSync(join(homedir(), ".tikcontrol-gcash-test.sqlite")),
  );
  const id = randomUUID(),
    create = checkout === "create";
  const res = await fetch(
    "https://api.paymongo.com/v1/checkout_sessions" +
      (create ? "" : "/" + checkout),
    {
      method: create ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        authorization: "Basic " + Buffer.from(key + ":").toString("base64"),
        "content-type": "application/json",
      },
      body: create
        ? JSON.stringify({
            data: {
              attributes: {
                reference_number: id,
                payment_method_types: ["gcash"],
                line_items: [
                  {
                    amount: 10000,
                    currency: "PHP",
                    name: "Test only - 60 minutes",
                    quantity: 1,
                  },
                ],
              },
            },
          })
        : undefined,
    },
  );
  if (!res.ok) throw Error("PayMongo test request failed: " + res.status);
  const { data } = await res.json();
  if (!create)
    return console.log(
      orders.confirm(checkout, data)
        ? "60 simulated minutes recorded."
        : "Already recorded.",
    );
  const url = new URL(data.attributes.checkout_url);
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".paymongo.com") ||
    data.attributes.livemode !== false ||
    !/^cs_[a-zA-Z0-9]+$/.test(data.id)
  )
    throw Error("Unexpected checkout");
  orders.create(id, data.id);
  console.log(data.id, url.href);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
