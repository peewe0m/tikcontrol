import {
  Controller,
  Req,
  Get,
  Post,
  Header,
  Body,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import type { IncomingMessage } from "node:http";
import { licensed, db, mutation } from "./auth";
import { Prisma } from "@prisma/client";

async function owner(req: IncomingMessage) {
  const auth = await licensed(req);
  if (!auth) throw new UnauthorizedException();
  return db.owner.findUniqueOrThrow({
    where: { id: auth.ownerId },
    select: { id: true, organizationId: true },
  });
}
@Controller("api/v1/router")
export class RouterController {
  @Get()
  @Header("Cache-Control", "no-store")
  async show(@Req() req: IncomingMessage) {
    const { organizationId } = await owner(req);
    const router = await db.router.findFirst({
      where: { organizationId },
      select: {
        name: true,
        failures: true,
        snapshot: true,
        observedAt: true,
        problem: true,
        nextPoll: true,
      },
    });
    return {
      router,
      stale:
        !router?.observedAt ||
        router.failures > 0 ||
        Date.now() - router.observedAt.getTime() > 45000,
    };
  }
  @Post()
  async add(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    const { id, organizationId } = await owner(req);
    if (
      typeof body?.name !== "string" ||
      Object.keys(body).length !== 1 ||
      !/^[-\p{L}\p{N} ._]{1,48}$/u.test(body.name.trim())
    )
      throw new BadRequestException();
    const name = body.name.trim();
    try {
      await db.$transaction(
        async (tx) => {
          if (await tx.router.count({ where: { organizationId } }))
            throw new ConflictException();
          await tx.router.create({ data: { organizationId, name } });
          await tx.event.create({
            data: { ownerId: id, action: "Router registered" },
          });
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
    return { ok: true };
  }
  @Post("check")
  async check(@Req() req: IncomingMessage) {
    mutation(req);
    const { organizationId } = await owner(req);
    const result = await db.router.updateMany({
      where: { organizationId, problem: { not: null } },
      data: { nextPoll: new Date(), problem: null },
    });
    if (!result.count) throw new ConflictException();
    return { queued: true };
  }
}
