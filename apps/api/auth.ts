import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  Res,
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  HttpException,
  Header,
} from "@nestjs/common";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PrismaClient, Prisma } from "@prisma/client";

export const db = new PrismaClient();
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const ttl = 8 * 60 * 60;
const id = "primary";
const secure =
  process.env.CODEX_PREVIEW_HOST || process.env.SECURE_COOKIE === "true";
function cookie(res: ServerResponse, value: string) {
  res.setHeader(
    "Set-Cookie",
    "tik_session=" +
      value +
      "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
      (value ? ttl : 0) +
      (secure ? "; Secure" : ""),
  );
}
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 ** 2 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function current(req: IncomingMessage) {
  const token = req.headers.cookie?.match(
    /(?:^|;\s*)tik_session=([a-f0-9]{64})(?:;|$)/,
  )?.[1];
  if (!token) return null;
  return db.session.findFirst({
    where: { digest: digest(token), expiresAt: { gt: new Date() } },
  });
}
export function mutation(req: IncomingMessage) {
  const origin = req.headers.origin;
  const allowed = ["http://localhost:3000", "http://127.0.0.1:3000"];
  if (process.env.CODEX_PREVIEW_HOST)
    allowed.push("https://" + process.env.CODEX_PREVIEW_HOST);
  if (
    !origin ||
    !allowed.includes(origin) ||
    req.headers["x-tikcontrol"] !== "1"
  )
    throw new ForbiddenException();
}
let attempts: number[] = [];
let running = 0;
@Controller("api/v1/auth")
export class Auth {
  @Get()
  @Header("Cache-Control", "no-store")
  async status(@Req() req: IncomingMessage) {
    const session = await current(req);
    if (!session) return { setup: !(await db.owner.count()) };
    return db.owner.findUniqueOrThrow({
      where: { id: session.ownerId },
      select: {
        email: true,
        events: {
          orderBy: { createdAt: "desc" },
          take: 15,
          select: { action: true, createdAt: true },
        },
      },
    });
  }
  @Post("logout")
  async logout(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    mutation(req);
    const session = await current(req);
    if (session)
      await db.$transaction([
        db.session.deleteMany({ where: { digest: session.digest } }),
        db.event.create({ data: { ownerId: id, action: "Signed out" } }),
      ]);
    cookie(res, "");
    return { ok: true };
  }
  @Post()
  async enter(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    if (
      typeof body?.email !== "string" ||
      typeof body.password !== "string" ||
      typeof body.setup !== "boolean"
    )
      throw new BadRequestException();
    const email = body.email.trim().toLowerCase(),
      password = body.password;
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      password.length < 12 ||
      password.length > 128
    )
      throw new BadRequestException();
    attempts = attempts.filter((t) => Date.now() - t < 60000);
    if (attempts.length >= 8 || running >= 2)
      throw new HttpException("Please wait a minute", 429);
    attempts.push(Date.now());
    running++;
    try {
      const owner = await db.owner.findUnique({ where: { id } });
      if (body.setup !== !owner) throw new ConflictException();
      const [salt, hash] = owner?.passwordHash.split(":") ?? [
        randomBytes(16).toString("hex"),
        "",
      ];
      const key = await derive(password, salt);
      if (
        owner &&
        (!timingSafeEqual(key, Buffer.from(hash, "hex")) ||
          owner.email !== email)
      ) {
        await db.event.create({
          data: { ownerId: id, action: "Sign-in failed" },
        });
        throw new UnauthorizedException();
      }
      const token = randomBytes(32).toString("hex");
      await db.$transaction(async (tx) => {
        if (!owner)
          await tx.owner.create({
            data: {
              id,
              email,
              passwordHash: salt + ":" + key.toString("hex"),
              organization: { create: { name: "TikControl" } },
            },
          });
        await tx.session.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        await tx.session.create({
          data: {
            ownerId: id,
            digest: digest(token),
            expiresAt: new Date(Date.now() + ttl * 1000),
          },
        });
        await tx.event.create({
          data: { ownerId: id, action: owner ? "Signed in" : "Owner created" },
        });
      });
      cookie(res, token);
      return { ok: true };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      )
        throw new ConflictException();
      throw e;
    } finally {
      running--;
    }
  }
}
