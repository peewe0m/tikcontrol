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
