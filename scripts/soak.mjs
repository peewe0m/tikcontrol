// Local release check. Uses only synthetic customers in a disposable schema.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { randomUUID, createHash } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
const seconds = Number(process.argv[2] || 60);
assert.ok(Number.isInteger(seconds) && seconds >= 5 && seconds <= 86400);
const url = new URL(process.env.DATABASE_URL);
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
const schema = "soak_" + randomUUID().replaceAll("-", "");
url.searchParams.set("schema", schema);
const env = {
  ...process.env,
  DATABASE_URL: url.href,
  API_PORT: "4198",
  CODEX_PREVIEW_HOST: "",
  PUBLIC_ORIGIN: "",
};
const db = new PrismaClient({ datasourceUrl: url.href });
let api;
try {
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env, stdio: "ignore" },
  );
  const sessions = [];
  for (let i = 0; i < 8; i++) {
    const token = randomUUID().replaceAll("-", "").repeat(2);
    const owner = await db.owner.create({
      data: {
        id: randomUUID(),
        access: "APPROVED",
        activatedAt: new Date(),
        email: i + "@example.invalid",
        passwordHash: "unused",
        organization: { create: { name: "Fixture" } },
        sessions: {
          create: {
            digest: createHash("sha256").update(token).digest("hex"),
            expiresAt: new Date(Date.now() + (seconds + 600) * 1000),
          },
        },
      },
    });
    sessions.push({ cookie: "tik_session=" + token, name: "Branch " + i });
    const branch = await db.branch.create({
      data: {
        organizationId: owner.organizationId,
        name: "Branch " + i,
        code: "shop",
      },
    });
    await db.branchSale.createMany({
      data: Array.from({ length: 1800 }, (_, n) => ({
        branchId: branch.id,
        dedupe: randomUUID(),
        reference: "Unit " + (n % 20),
        day: new Date(Date.UTC(2026, 0, 1 + Math.floor(n / 20)))
          .toISOString()
          .slice(0, 10),
        source: "juanfi",
        observedAt: new Date(),
        cents: 100 + i,
      })),
    });
  }
  api = spawn(process.execPath, ["dist/api/main.js"], {
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const base = "http://127.0.0.1:4198/api/v1/";
  for (let i = 0; i < 100; i++) {
    await delay(100);
    assert.equal(api.exitCode, null);
    if (await fetch(base + "auth").catch(() => null)) break;
  }
  const latencies = [],
    begin = performance.now();
  let completed = 0,
    errors = 0;
  await Promise.all(
    sessions.map(async ({ cookie, name }, i) => {
      let n = 0;
      while (performance.now() - begin < seconds * 1000) {
        const start = performance.now();
        const history = n++ % 3 === 0;
        try {
          const res = await fetch(
            base +
              (history ? "branches?from=2026-01-01&to=2026-03-31" : "router"),
            { headers: { cookie }, signal: AbortSignal.timeout(5000) },
          );
          assert.equal(res.status, 200);
          const body = await res.json();
          if (history) {
            assert.equal(body.branches.length, 1);
            assert.equal(body.branches[0].name, name);
            assert.equal(body.days.length, 90);
            assert.ok(
              body.days.every((d) => d.cents === String(20 * (100 + i))),
            );
          } else assert.equal(body.router, null);
          completed++;
          if (latencies.length < 100000)
            latencies.push(performance.now() - start);
        } catch {
          errors++;
        }
        await delay(120);
      }
    }),
  );
  latencies.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      seconds,
      clients: 8,
      seedRows: 14400,
      completed,
      errors,
      p95ms: Math.ceil(latencies[Math.floor(latencies.length * 0.95)]),
      maxMs: Math.ceil(latencies.at(-1)),
    }),
  );
  assert.equal(errors, 0);
  assert.ok(completed > 0);
} finally {
  api?.kill();
  await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
  await db.$disconnect();
}
