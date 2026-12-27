import {
  Controller,
  Get,
  Post,
  Body,
  Header,
  Query,
  Req,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { Prisma } from "@prisma/client";
import { db, mutation, licensed } from "./auth";
async function tenant(req: IncomingMessage) {
  const s = await licensed(req);
  if (!s) throw new UnauthorizedException();
  return db.owner.findUniqueOrThrow({
    where: { id: s.ownerId },
    select: { id: true, organizationId: true },
  });
}
function validDate(day: unknown): day is string {
  return (
    typeof day === "string" &&
    /^20\d\d-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  );
}
@Controller("api/v1/branches")
export class Branches {
  @Get()
  @Header("Cache-Control", "no-store")
  async report(
    @Req() req: IncomingMessage,
    @Query("from") from: string,
    @Query("to") to: string,
  ) {
    const { organizationId } = await tenant(req);
    if (
      !validDate(from) ||
      !validDate(to) ||
      from > to ||
      Date.parse(to) - Date.parse(from) > 365 * 86400000
    )
      throw new BadRequestException();
    const branches = await db.branch.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    const days = await db.branchSale.groupBy({
      by: ["branchId", "day", "source"],
      where: { branch: { organizationId }, day: { gte: from, lte: to } },
      _sum: { cents: true },
      _count: true,
      orderBy: { day: "desc" },
    });
    const devices = await db.branchSale.groupBy({
      by: ["branchId", "reference"],
      where: { branch: { organizationId }, source: "juanfi" },
      _max: { observedAt: true, day: true },
    });
    const expenses = await db.branchSale.findMany({
      where: {
        branch: { organizationId },
        source: "expense",
        day: { gte: from, lte: to },
      },
      select: { branchId: true, day: true, reference: true, cents: true },
      orderBy: { day: "desc" },
    });
    const coins = await db.branchSale.findMany({
      where: {
        branch: { organizationId },
        source: "coin",
        day: { gte: from, lte: to },
      },
      orderBy: { observedAt: "desc" },
      take: 200,
      select: {
        branchId: true,
        reference: true,
        observedAt: true,
        cents: true,
      },
    });
    return {
      coins: coins.map((c) => ({ ...c, cents: String(c.cents) })),
      devices: devices.map((d) => ({
        branchId: d.branchId,
        name: d.reference,
        last: d._max.observedAt,
      })),
      expenses: expenses.map((e) => ({ ...e, cents: String(e.cents) })),
      branches,
      days: days.map((d) => ({
        branchId: d.branchId,
        day: d.day,
        source: d.source,
        count: d._count,
        cents: String(d._sum.cents),
      })),
    };
  }
  @Post()
  async save(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    const { organizationId, id } = await tenant(req);
    try {
      if (body?.action === "create") {
        const name =
          typeof body.name === "string"
            ? body.name.trim().replace(/ +/g, " ")
            : "";
        if (!/^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,59}$/.test(name))
          throw new BadRequestException();
        return await db.branch.create({
          data: { organizationId, name, code: name.toLowerCase() },
          select: { id: true, name: true },
        });
      }
      const { branchId, rows } = body || {};
      if (
        body?.action !== "record" ||
        typeof branchId !== "string" ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(branchId) ||
        !Array.isArray(rows) ||
        !rows.length ||
        rows.length > 200
      )
        throw new BadRequestException();
      return await db.$transaction(
        async (tx) => {
          return recordBatch(tx, organizationId, id, branchId, rows);
        },
        { isolationLevel: "Serializable", timeout: 15000 },
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(e.code)
      )
        throw new ConflictException();
      throw e;
    }
  }
}

export async function recordBatch(
  tx: Prisma.TransactionClient,
  organizationId: string,
  id: string,
  branchId: string,
  rows: Record<string, unknown>[],
  trustedFeed = false,
) {
  if (
    !(await tx.branch.findFirst({
      where: { organizationId, id: branchId },
    }))
  )
    throw new BadRequestException();
  let changed = 0;
  for (const row of rows) {
    const { source, day, cents, reference, observedAt } = row || {};
    if (
      typeof source !== "string" ||
      typeof cents !== "number" ||
      typeof observedAt !== "number"
    )
      throw new BadRequestException();
    if (
      !(trustedFeed
        ? source === "coin" && cents > 0
        : ["juanfi", "voucher", "cash", "expense"].includes(source)) ||
      !validDate(day) ||
      !Number.isSafeInteger(cents) ||
      cents < 0 ||
      cents > 9999999999999 ||
      typeof reference !== "string" ||
      !reference.length ||
      reference.length > 160 ||
      /[\x00-\x1f]/.test(reference) ||
      !Number.isSafeInteger(observedAt) ||
      observedAt < 1 ||
      observedAt > Date.now() + 300000
    )
      throw new BadRequestException();
    const dedupe = JSON.stringify([
      organizationId,
      source,
      reference,
      source === "voucher" || source === "coin" ? "" : day,
    ]);
    const old = await tx.branchSale.findUnique({ where: { dedupe } });
    if (old) {
      if (old.branchId !== branchId || old.day !== day)
        throw new ConflictException(
          "Record already assigned to a different branch or day.",
        );
      if (source === "coin" && old.observedAt.getTime() !== observedAt)
        throw new ConflictException();
      if (old.cents === BigInt(cents)) {
        if (source === "juanfi" && observedAt > old.observedAt.getTime())
          await tx.branchSale.update({
            where: { dedupe },
            data: { observedAt: new Date(observedAt) },
          });
        continue;
      }
      if (
        source === "coin" ||
        source === "expense" ||
        source === "voucher" ||
        observedAt <= old.observedAt.getTime() ||
        (source === "juanfi" && old.cents > BigInt(cents))
      )
        throw new ConflictException(
          "Conflicting receipt or counter reset. Review manually.",
        );
      await tx.branchSale.update({
        where: { dedupe },
        data: { cents, observedAt: new Date(observedAt) },
      });
    } else
      await tx.branchSale.create({
        data: {
          branchId,
          source,
          day,
          reference,
          dedupe,
          cents,
          observedAt: new Date(observedAt),
        },
      });
    changed++;
  }
  if (changed)
    await tx.event.create({
      data: {
        ownerId: id,
        action: "Branch sales saved · " + changed + " · " + branchId,
      },
    });
  return { changed };
}
