import { gcashReady, verifyGCash } from "./payments";
import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Header,
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db, current, mutation } from "./auth";
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const master = "primary";
async function admin(req: IncomingMessage) {
  if ((await current(req))?.ownerId !== master) throw new ForbiddenException();
}
@Controller("api/v1")
export class Commercial {
  @Get("commercial")
  @Header("Cache-Control", "no-store")
  async overview(@Req() req: IncomingMessage) {
    await admin(req);
    const now = new Date();
    const customers = await db.owner.findMany({
      where: { id: { not: master }, deletedAt: null },
      orderBy: [{ access: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        email: true,
        access: true,
        issuedAt: true,
        activatedAt: true,
        validUntil: true,
        termDays: true,
        createdAt: true,
        sessions: {
          where: { expiresAt: { gt: now } },
          select: { seenAt: true },
        },
        events: {
          where: { action: "Signed in" },
          take: 1,
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        },
      },
    });
    const payments = await db.payment.aggregate({
      _sum: { cents: true },
      _count: true,
    });
    const monthly = await db.$queryRaw<
      { month: string; method: string; count: number; cents: string }[]
    >`SELECT to_char("createdAt" + interval '8 hours', 'YYYY-MM') AS month, method, count(*)::int AS count, sum(cents)::text AS cents FROM "Payment" GROUP BY 1,2 ORDER BY 1 DESC,2`;
    return {
      monthly,
      gcash: gcashReady(),
      total: payments._sum.cents ?? 0,
      count: payments._count,
      customers: customers.map(({ sessions, events, ...row }) => ({
        ...row,
        lastLogin: events[0]?.createdAt ?? null,
        signedIn: sessions.length > 0,
        active: sessions.some(
          (s) => s.seenAt && now.getTime() - s.seenAt.getTime() < 300000,
        ),
      })),
    };
  }
  @Post("presence")
  async presence(@Req() req: IncomingMessage) {
    mutation(req);
    const session = await current(req);
    if (!session) throw new UnauthorizedException();
    await db.session.updateMany({
      where: { digest: session.digest },
      data: { seenAt: new Date() },
    });
    return { ok: true };
  }
  @Post("commercial")
  @Header("Cache-Control", "no-store")
  async manage(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    await admin(req);
    const id = body?.id,
      action = body?.action;
    if (typeof id !== "string" || id === master || typeof action !== "string")
      throw new BadRequestException();
    const term = String(body.days ?? "0");
    if (
      !["0", "30", "90", "365"].includes(term) ||
      (action === "renew" && term === "0")
    )
      throw new BadRequestException();
    const days = Number(term) || null;
    const method = body.method ?? "manual";
    if (method !== "manual" && method !== "gcash")
      throw new BadRequestException();
    if (action === "payment" || action === "renew") {
      if (
        typeof body.amount !== "string" ||
        !/^\d{1,7}(\.\d{1,2})?$/.test(body.amount) ||
        Number(body.amount) <= 0 ||
        typeof body.reference !== "string" ||
        !/^[-a-zA-Z0-9._]{3,80}$/.test(body.reference)
      )
        throw new BadRequestException();
      if (method === "gcash")
        await verifyGCash(
          body.reference,
          Math.round(Number(body.amount) * 100),
        );
      else if (/^pay_/i.test(body.reference)) throw new BadRequestException();
    }
    const key = "TC-" + randomBytes(24).toString("hex").toUpperCase();
    try {
      return await db.$transaction(
        async (tx) => {
          const where = { id, deletedAt: null };
          if (action === "delete") {
            const changed = await tx.owner.updateMany({
              where,
              data: {
                email: randomUUID() + "@deleted.invalid",
                passwordHash: "",
                deletedAt: new Date(),
                access: "REJECTED",
                licenseHash: null,
                activatedAt: null,
              },
            });
            if (!changed.count) throw new ConflictException();
            await tx.session.deleteMany({ where: { ownerId: id } });
          } else if (action === "issue" || action === "revoke") {
            const updated = await tx.owner.updateMany({
              where: {
                ...where,
                access: "APPROVED",
                ...(action === "issue" ? { activatedAt: null } : {}),
              },
              data:
                action === "issue"
                  ? {
                      issuedAt: new Date(),
                      licenseHash: hash(key),
                      termDays: days,
                      validUntil: null,
                    }
                  : {
                      issuedAt: null,
                      licenseHash: null,
                      activatedAt: null,
                      validUntil: null,
                      termDays: null,
                    },
            });
            if (!updated.count) throw new ConflictException();
            if (action === "revoke")
              await tx.session.deleteMany({ where: { ownerId: id } });
          } else if (action === "payment" || action === "renew") {
            const owner = await tx.owner.findFirst({
              where: { ...where, access: "APPROVED" },
            });
            if (!owner) throw new ConflictException();
            if (action === "renew") {
              if (!owner.activatedAt || !owner.validUntil || !days)
                throw new ConflictException();
              const expires = new Date(
                Math.max(Date.now(), owner.validUntil.getTime()) +
                  days * 86400000,
              );
              await tx.owner.update({
                where: { id },
                data: { validUntil: expires, termDays: days },
              });
              await tx.event.create({
                data: {
                  ownerId: id,
                  action: "Renewed through " + expires.toISOString(),
                },
              });
            }
            if (
              method === "gcash" &&
              (await tx.checkout.findUnique({
                where: { payment: String(body.reference).toUpperCase() },
              }))
            )
              throw new ConflictException();
            await tx.payment.create({
              data: {
                ownerId: id,
                method,
                days: action === "renew" ? days : null,
                cents: Math.round(Number(body.amount) * 100),
                reference: String(body.reference).toUpperCase(),
              },
            });
          } else throw new BadRequestException();
          await tx.event.create({
            data: { ownerId: master, action: action + " · " + id },
          });
          return action === "issue" ? { key } : { ok: true };
        },
        { isolationLevel: "Serializable" },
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
  @Post("activate")
  async activate(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    const session = await current(req);
    if (!session || session.ownerId === master) throw new ForbiddenException();
    if (typeof body?.key !== "string" || !/^TC-[A-F0-9]{48}$/.test(body.key))
      throw new BadRequestException();
    await db.$transaction(async (tx) => {
      const owner = await tx.owner.findUniqueOrThrow({
        where: { id: session.ownerId },
        select: { termDays: true },
      });
      const now = new Date();
      const result = await tx.owner.updateMany({
        where: {
          id: session.ownerId,
          access: "APPROVED",
          deletedAt: null,
          activatedAt: null,
          licenseHash: hash(body.key as string),
        },
        data: {
          activatedAt: now,
          licenseHash: null,
          validUntil: owner.termDays
            ? new Date(now.getTime() + owner.termDays * 86400000)
            : null,
        },
      });
      if (!result.count) throw new BadRequestException();
      await tx.event.create({
        data: { ownerId: session.ownerId, action: "Full access activated" },
      });
    });
    return { ok: true };
  }
}
