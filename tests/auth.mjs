import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { setTimeout as pause } from "node:timers/promises";

test("isolated owner lifecycle", async (t) => {
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  const schema = "test_" + randomUUID().replaceAll("-", "");
  url.searchParams.set("schema", schema);
  const env = {
    ...process.env,
    DATABASE_URL: url.href,
    TIK_MASTER_TOTP: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
    API_PORT: "4197",
    TIK_SETUP_CODE: randomUUID(),
    PUBLIC_ORIGIN: "",
  };
  const db = new PrismaClient({ datasourceUrl: url.href });
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env },
  );
  const api = spawn(process.execPath, ["dist/api/main.js"], {
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  t.after(async () => {
    api.kill();
    await db.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE');
    await db.$disconnect();
  });
  const base = "http://127.0.0.1:4197/api/v1/";
  for (let i = 0; i < 60; i++) {
    await pause(100);
    if (api.exitCode !== null) assert.fail("Test API did not start");
    if (await fetch(base + "auth").catch(() => null)) break;
  }
  const body = {
    email: "owner@example.test",
    password: randomUUID(),
    setup: true,
  };
  const post = (path = "auth", cookie = "", origin = "http://localhost:3000") =>
    fetch(base + path, {
      method: "POST",
      headers: {
        origin,
        cookie,
        "content-type": "application/json",
        "x-tikcontrol": "1",
      },
      body: JSON.stringify(body),
    });
  const health = (cookie) => fetch(base + "health", { headers: { cookie } });
  assert.equal((await post("auth", "", "https://invalid.example")).status, 403);
  assert.equal((await post()).status, 403);
  body.setupCode = env.TIK_SETUP_CODE;
  const created = await post();
  assert.equal(created.status, 201);
  const cookie = created.headers.get("set-cookie").split(";")[0];
  assert.match(created.headers.get("set-cookie"), /HttpOnly/);
  assert.equal((await post()).status, 409);
  const register = (data) =>
    fetch(base + "router", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        cookie,
        "x-tikcontrol": "1",
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
  assert.equal((await fetch(base + "router")).status, 401);
  assert.equal((await register({ name: "Lab", host: "invalid" })).status, 400);
  assert.equal((await register({ name: "Lab" })).status, 201);
  assert.equal((await register({ name: "Other" })).status, 201);
  assert.equal((await register({ name: "Lab" })).status, 409);
  const status = await (
    await fetch(base + "router", { headers: { cookie } })
  ).json();
  assert.equal(status.fleet.length, 2);
  assert.equal(status.router.name, "Lab");
  assert.equal(status.stale, true);
  await db.heartbeat.create({ data: { id: "worker" } });
  assert.equal((await health(cookie)).status, 200);
  assert.equal((await post("auth/logout", cookie)).status, 201);
  assert.equal((await health(cookie)).status, 401);
  body.setup = false;
  const password = body.password;
  body.password = randomUUID();
  assert.equal((await post()).status, 401);
  body.password = password;
  assert.equal((await post()).status, 401);
  body.otp = new TOTP({ secret: env.TIK_MASTER_TOTP }).generate();
  const second = (await post()).headers.get("set-cookie").split(";")[0];
  assert.equal((await health(second)).status, 200);
  assert.equal(await db.event.count(), 6);
  assert.equal((await post()).status, 401);
  Object.assign(body, {
    email: "second@example.test",
    register: true,
    master: true,
  });
  delete body.setupCode;
  const registered = await post();
  assert.deepEqual(await registered.json(), { pending: true });
  assert.equal(registered.headers.get("set-cookie"), null);
  body.register = false;
  assert.equal((await post()).status, 403);
  const list = async (token) =>
    fetch(base + "auth/registrations", { headers: { cookie: token } });
  const [request] = await (await list(second)).json();
  assert.equal(request.access, "PENDING");
  assert.ok(!request.passwordHash);
  const review = (token, access = "APPROVED", id = request.id) =>
    fetch(base + "auth/review", {
      method: "POST",
      headers: {
        cookie: token,
        origin: "http://localhost:3000",
        "x-tikcontrol": "1",
        "content-type": "application/json",
      },
      body: JSON.stringify({ id, access }),
    });
  assert.equal((await review("")).status, 403);
  assert.equal((await review(second)).status, 201);
  assert.equal((await review(second)).status, 409);
  const approved = (await post()).headers.get("set-cookie").split(";")[0];
  assert.equal((await list(approved)).status, 403);
  assert.equal((await review(approved)).status, 403);
  const send = (path, token, data) =>
    fetch(base + path, {
      method: "POST",
      headers: {
        cookie: token,
        origin: "http://localhost:3000",
        "x-tikcontrol": "1",
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
  const manage = (action, data = {}) =>
    send("commercial", second, { action, id: request.id, ...data });
  const summary = async () =>
    (await fetch(base + "commercial", { headers: { cookie: second } })).json();
  assert.equal((await health(approved)).status, 403);
  assert.equal(
    (await send("commercial", approved, { action: "issue", id: request.id }))
      .status,
    403,
  );
  assert.equal((await manage("delete", { id: "primary" })).status, 400);
  const { key } = await (await manage("issue", { days: "30" })).json();
  assert.ok(key.startsWith("TC-"));
  assert.equal((await send("activate", approved, { key })).status, 201);
  assert.equal((await send("activate", approved, { key })).status, 400);
  assert.equal((await health(approved)).status, 200);
  await send("presence", approved, {});
  const branch = (token, body) => send("branches", token, body);
  const listSales = async (token) =>
    (
      await fetch(base + "branches?from=2026-01-01&to=2026-12-31", {
        headers: { cookie: token },
      })
    ).json();
  const shop = await (
    await branch(approved, { action: "create", name: "Test Shop" })
  ).json();
  assert.ok(shop.id);
  const { capture } = await import("../dist/worker/sales.js");
  const read = async (path) =>
    path.startsWith("system/identity")
      ? [{ name: "Lab" }]
      : path.startsWith("system/clock")
        ? [{ date: "2026-12-27" }]
        : [
            {
              name: "JF-Sales-One-State-V1",
              source:
                "V1,12345,2026-12-27,105712,2026-12,2026,125,550,775,1200,1200,22,33,44,55,2026-12-01",
            },
          ];
  const routerId = status.router.id;
  await assert.rejects(capture(db, routerId, shop.id, "Lab", read));
  const own = await (
    await branch(second, { action: "create", name: "Worker" })
  ).json();
  await assert.rejects(capture(db, routerId, own.id, "Wrong", read));
  await capture(db, routerId, own.id, "Lab", read);
  await capture(db, routerId, own.id, "Lab", read);
  assert.equal((await listSales(second)).days.length, 1);
  assert.equal((await listSales(approved)).days.length, 0);
  const access = { branchId: own.id, email: body.email, role: "Staff" };
  const mine = async () =>
    (await fetch(base + "team/mine", { headers: { cookie: approved } })).json();
  assert.equal((await send("team", approved, access)).status, 403);
  assert.equal((await send("team", second, access)).status, 201);
  assert.equal((await mine())[0].role, "Staff");
  assert.equal(
    (await send("team", second, { ...access, role: "Manager" })).status,
    201,
  );
  assert.equal((await mine())[0].role, "Manager");
  assert.equal(
    (await send("team", second, { ...access, role: "Revoke" })).status,
    201,
  );
  assert.equal((await mine()).length, 0);
  const { transactionBatches } = await import("../dist/worker/sales.js");
  const { recordBatch } = await import("../dist/api/branches.js");
  const coin = {
    identity: "Lab",
    device: "V1",
    id: "123",
    occurredAt: Date.parse("2025-12-31T16:01:00Z"),
    cents: 500,
  };
  const importCoin = async (item) =>
    db.$transaction((tx) =>
      recordBatch(
        tx,
        statusOrg,
        "primary",
        own.id,
        transactionBatches(JSON.stringify(item), "Lab")[0],
        true,
      ),
    );
  const statusOrg = (
    await db.branch.findUniqueOrThrow({ where: { id: own.id } })
  ).organizationId;
  assert.equal((await importCoin(coin)).changed, 1);
  assert.equal((await importCoin(coin)).changed, 0);
  await assert.rejects(importCoin({ ...coin, cents: 100 }));
  await assert.rejects(importCoin({ ...coin, identity: "Other" }));
  assert.equal((await listSales(approved)).coins.length, 0);
  assert.equal((await listSales(second)).coins.length, 1);
  const row = {
    day: "2026-01-01",
    source: "juanfi",
    reference: "Lab/1",
    cents: 200,
    observedAt: Date.now(),
  };
  const record = { action: "record", branchId: shop.id, rows: [row] };
  assert.equal((await branch(second, record)).status, 400);
  assert.equal((await branch(approved, record)).status, 201);
  assert.equal((await (await branch(approved, record)).json()).changed, 0);
  row.cents = 300;
  row.observedAt += 100;
  assert.equal((await branch(approved, record)).status, 201);
  row.cents = 100;
  row.observedAt += 100;
  assert.equal((await branch(approved, record)).status, 409);
  assert.equal((await listSales(approved)).days[0].cents, "300");
  assert.equal((await listSales(second)).days.length, 2);
  const { settle } = await import("../dist/api/checkout.js");
  const order = await db.checkout.create({
    data: {
      id: randomUUID(),
      branchId: own.id,
      minutes: 60,
      cents: 10000,
      provider: "cs_test",
      codeHash: "test",
      sealed: "fixture",
    },
  });
  const paymentData = {
    id: order.provider,
    type: "checkout_session",
    attributes: {
      livemode: true,
      reference_number: order.id,
      payments: [
        {
          id: "pay_12345678",
          type: "payment",
          attributes: {
            status: "paid",
            currency: "PHP",
            livemode: true,
            source: { type: "gcash" },
            amount: 10000,
            amount_refunded: 0,
            paid_at: Math.floor(Date.now() / 1000),
          },
        },
      ],
    },
  };
  const wrong = structuredClone(paymentData);
  wrong.attributes.payments[0].attributes.amount = 6000;
  await assert.rejects(settle(db, order, wrong));
  await settle(db, order, paymentData);
  await settle(db, order, paymentData);
  assert.equal(await db.branchSale.count({ where: { source: "gcash" } }), 1);
  const otherOrder = await db.checkout.create({
    data: {
      id: randomUUID(),
      branchId: own.id,
      minutes: 60,
      cents: 10000,
      provider: "cs_second",
      codeHash: "test2",
      sealed: "fixture",
    },
  });
  paymentData.id = otherOrder.provider;
  paymentData.attributes.reference_number = otherOrder.id;
  await assert.rejects(settle(db, otherOrder, paymentData));
  assert.equal(
    (await send("checkout", approved, { action: "check", id: order.id }))
      .status,
    403,
  );
  const expense = {
    ...record,
    rows: [{ ...row, source: "expense", reference: "Power 1" }],
  };
  assert.equal((await branch(approved, expense)).status, 201);
  assert.equal((await (await branch(approved, expense)).json()).changed, 0);
  expense.rows[0].cents++;
  assert.equal((await branch(approved, expense)).status, 409);
  assert.equal((await listSales(approved)).devices.length, 1);
  assert.equal((await listSales(second)).expenses.length, 0);
  assert.equal((await summary()).total, 0);
  const initial = await db.owner.findUniqueOrThrow({
    where: { id: request.id },
  });
  assert.equal(initial.validUntil - initial.activatedAt, 30 * 86400000);
  await db.owner.update({
    where: { id: request.id },
    data: { validUntil: new Date(0) },
  });
  assert.equal((await health(approved)).status, 403);
  assert.equal((await branch(approved, record)).status, 403);
  const payment = { amount: "250.50", reference: "TEST-01" };
  assert.equal((await manage("renew", { ...payment, days: "7" })).status, 400);
  assert.equal((await manage("renew", { ...payment, days: "90" })).status, 201);
  assert.equal((await health(approved)).status, 200);
  const expires = async () =>
    +(await db.owner.findUniqueOrThrow({ where: { id: request.id } }))
      .validUntil;
  const after = await expires();
  assert.ok(after > Date.now() + 89 * 86400000);
  assert.equal((await manage("renew", { ...payment, days: "90" })).status, 409);
  assert.equal(await expires(), after);
  assert.equal((await summary()).monthly[0].cents, "25050");
  assert.equal((await manage("payment", payment)).status, 409);
  const report = await summary();
  assert.equal(report.total, 25050);
  assert.equal(report.customers.length, 1);
  assert.ok(report.customers[0].active && report.customers[0].signedIn);
  assert.ok(!JSON.stringify(report).includes(key));
  assert.equal(
    (
      await (
        await fetch(base + "router", { headers: { cookie: approved } })
      ).json()
    ).router,
    null,
  );
  Object.assign(body, { email: "declined@example.test", register: true });
  assert.equal((await post()).status, 201);
  const [other] = await (await list(second)).json();
  assert.equal((await review(second, "REJECTED", other.id)).status, 201);
  assert.equal(
    (await db.owner.findUnique({ where: { id: other.id } })).access,
    "REJECTED",
  );
  assert.equal((await manage("revoke")).status, 201);
  assert.equal((await health(approved)).status, 401);
  assert.equal((await manage("delete")).status, 201);
  assert.equal((await summary()).customers.length, 1);
  assert.equal((await summary()).total, 25050);
  await db.session.updateMany({ data: { expiresAt: new Date(0) } });
  assert.equal((await health(second)).status, 401);
});
import { step } from "../dist/api/mfa.js";
import { TOTP } from "otpauth";
test("master authenticator accepts fresh codes and rejects expired ones", () => {
  const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  const token = new TOTP({ secret }).generate({ timestamp: 300000 });
  assert.equal(step(secret, token, 300000), 10n);
  assert.throws(() => step(secret, token, 900000));
  assert.throws(() => step(secret, ""));
});
