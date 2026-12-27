import { readFile } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { recordBatch } from "../api/branches";
import { transport } from "./router";
const { readSales } = require("../../connector/sales.cjs");
export async function capture(
  db: PrismaClient,
  routerId: string,
  branchId: string,
  expected: string,
  read: Awaited<ReturnType<typeof transport>>,
  feed?: string,
) {
  const router = await db.router.findUniqueOrThrow({
    where: { id: routerId },
    include: {
      organization: {
        include: {
          owner: {
            select: {
              id: true,
              access: true,
              deletedAt: true,
              activatedAt: true,
              validUntil: true,
            },
          },
        },
      },
    },
  });
  const owner = router.organization.owner;
  if (
    !owner ||
    owner.deletedAt ||
    owner.access !== "APPROVED" ||
    (owner.id !== "primary" &&
      (!owner.activatedAt ||
        (owner.validUntil && owner.validUntil <= new Date())))
  )
    throw Error("Access");
  if (
    !expected ||
    (await read("system/identity?.proplist=name"))[0]?.name !== expected
  )
    throw Error("Identity");
  if (feed) {
    const data = await readFile(feed, "utf8");
    for (const batch of transactionBatches(data, expected)) {
      await db.$transaction(
        (tx) =>
          recordBatch(
            tx,
            router.organizationId,
            owner.id,
            branchId,
            batch,
            true,
          ),
        { isolationLevel: "Serializable", timeout: 30000 },
      );
    }
  }
  const sales = await readSales(read);
  if (!sales.totals) throw Error("Incomplete");
  const rows = sales.devices.map(
    (d: { device: string; amounts: number[] }) => ({
      source: "juanfi",
      reference: expected + "/" + d.device,
      day: sales.today,
      cents: d.amounts[0],
      observedAt: sales.readAt,
    }),
  );
  await db.$transaction(
    (tx) => recordBatch(tx, router.organizationId, owner.id, branchId, rows),
    { isolationLevel: "Serializable", timeout: 30000 },
  );
}
export async function syncCounters(db: PrismaClient) {
  const file = process.env.TIK_ROUTER_MAP;
  if (!file) return;
  const map: Record<string, NodeJS.ProcessEnv> = JSON.parse(
    await readFile(file, "utf8"),
  );
  for (const [id, config] of Object.entries(map)) {
    if (!config.BRANCH_ID) continue;
    try {
      await capture(
        db,
        id,
        config.BRANCH_ID,
        config.EXPECTED_IDENTITY || "",
        await transport(undefined, config),
        config.TRANSACTIONS_FILE,
      );
    } catch {
      console.error(
        "Counter sync skipped for router",
        id,
        "Check identity, branch, permissions and counter freshness.",
      );
    }
  }
}

export function transactionBatches(data: string, expected: string) {
  const rows = [];
  for (const line of data.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const { identity, device, id, occurredAt, cents } = JSON.parse(line);
    if (
      identity !== expected ||
      ![device, id].every(
        (x) => typeof x === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(x),
      ) ||
      !Number.isSafeInteger(occurredAt) ||
      occurredAt < 946684800000 ||
      occurredAt > Date.now() + 300000 ||
      !Number.isSafeInteger(cents) ||
      cents <= 0
    )
      throw Error("Invalid transaction");
    rows.push({
      source: "coin",
      reference: [identity, device, id].join("/"),
      day: new Date(occurredAt + 28800000).toISOString().slice(0, 10),
      observedAt: occurredAt,
      cents,
    });
  }
  const chunks = [];
  for (let i = 0; i < rows.length; i += 200)
    chunks.push(rows.slice(i, i + 200));
  return chunks;
}
