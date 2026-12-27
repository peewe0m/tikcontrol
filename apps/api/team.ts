import {
  Controller,
  Req,
  Body,
  Get,
  Post,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { db, licensed, current, mutation } from "./auth";

async function business(req: IncomingMessage) {
  const s = await licensed(req);
  if (!s) throw new ForbiddenException();
  return db.owner.findUniqueOrThrow({
    where: { id: s.ownerId },
    select: { id: true, organizationId: true },
  });
}
@Controller("api/v1/team")
export class Team {
  @Get()
  async list(@Req() req: IncomingMessage) {
    const { organizationId } = await business(req);
    return db.branch.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        assignments: {
          select: { role: true, employee: { select: { email: true } } },
        },
      },
      orderBy: { name: "asc" },
    });
  }
  @Post()
  async set(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    const { id, organizationId } = await business(req);
    const { branchId, email, role } = body ?? {};
    if (
      typeof branchId !== "string" ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(branchId) ||
      typeof email !== "string" ||
      typeof role !== "string" ||
      !["Staff", "Manager", "Revoke"].includes(role)
    )
      throw new BadRequestException();
    return db.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: branchId, organizationId },
      });
      if (!branch) throw new ForbiddenException();
      const employee = await tx.owner.findUnique({
        where: { email: email.trim().toLowerCase() },
      });
      if (
        !employee ||
        employee.id === id ||
        employee.id === "primary" ||
        (role !== "Revoke" &&
          (employee.deletedAt || employee.access !== "APPROVED"))
      )
        throw new BadRequestException();
      const key = { employeeId: employee.id, branchId };
      if (role === "Revoke") await tx.assignment.deleteMany({ where: key });
      else
        await tx.assignment.upsert({
          where: { employeeId_branchId: key },
          create: { ...key, role },
          update: { role },
        });
      await tx.event.create({
        data: {
          ownerId: id,
          action: role + " · " + branch.name + " · " + employee.email,
        },
      });
      return { ok: true };
    });
  }
  @Get("mine")
  async mine(@Req() req: IncomingMessage) {
    const session = await current(req);
    if (!session) throw new ForbiddenException();
    const day = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
    const assignments = await db.assignment.findMany({
      where: {
        employeeId: session.ownerId,
        branch: {
          organization: {
            owner: {
              deletedAt: null,
              access: "APPROVED",
              OR: [
                { id: "primary" },
                {
                  activatedAt: { not: null },
                  OR: [
                    { validUntil: null },
                    { validUntil: { gt: new Date() } },
                  ],
                },
              ],
            },
          },
        },
      },
      select: {
        id: true,
        role: true,
        branch: { select: { id: true, name: true } },
      },
    });
    return Promise.all(
      assignments.map(async ({ id, role, branch }) => {
        const rows = await db.branchSale.groupBy({
          by: ["source"],
          where: {
            branchId: branch.id,
            day,
            source: {
              in:
                role === "Manager"
                  ? ["juanfi", "expense", "voucher", "cash", "coin"]
                  : ["juanfi"],
            },
          },
          _sum: { cents: true },
        });
        return {
          id,
          role,
          day,
          name: branch.name,
          rows: rows.map((r) => ({
            source: r.source,
            cents: String(r._sum.cents),
          })),
        };
      }),
    );
  }
}
