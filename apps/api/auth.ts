import { step } from "./mfa";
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
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PrismaClient, Prisma } from "@prisma/client";

export const db = new PrismaClient();
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const ttl = 8 * 60 * 60;
const id = "primary";
const secure =
  process.env.PUBLIC_ORIGIN ||
  process.env.CODEX_PREVIEW_HOST ||
  process.env.SECURE_COOKIE === "true";
function cookie(res: ServerResponse, value: string) {
  res.setHeader(
    "Set-Cookie",
    "tik_session=" +
      value +
      (process.env.CODEX_PREVIEW_HOST
        ? "; Path=/; HttpOnly; SameSite=None; Partitioned; Max-Age="
        : "; Path=/; HttpOnly; SameSite=Lax; Max-Age=") +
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
  const token =
    (process.env.CODEX_PREVIEW_HOST && req.headers["x-tik-session"]) ||
    req.headers.cookie?.match(
      /(?:^|;\s*)tik_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
  return db.session.findFirst({
    where: {
      owner: { access: "APPROVED", deletedAt: null },
      digest: digest(token),
      expiresAt: { gt: new Date() },
    },
  });
}
export function mutation(req: IncomingMessage) {
  const origin = req.headers.origin;
  const allowed = process.env.PUBLIC_ORIGIN
    ? [process.env.PUBLIC_ORIGIN]
    : ["http://localhost:3000", "http://127.0.0.1:3000"];
  if (process.env.CODEX_PREVIEW_HOST)
    allowed.push("https://" + process.env.CODEX_PREVIEW_HOST);
  if (
    !origin ||
    !allowed.includes(origin) ||
    req.headers["x-tikcontrol"] !== "1"
  )
    throw new ForbiddenException();
}
const attempts = new Map<string, number[]>();
let running = 0;
@Controller("api/v1/auth")
export class Auth {
  @Get()
  @Header("Cache-Control", "no-store")
  async status(@Req() req: IncomingMessage) {
    const session = await current(req);
    if (!session) return { setup: !(await db.owner.count()) };
    return {
      master: session.ownerId === id,
      ...(await db.owner.findUniqueOrThrow({
        where: { id: session.ownerId },
        select: {
          email: true,
          activatedAt: true,
          validUntil: true,
          events: {
            orderBy: { createdAt: "desc" },
            take: 15,
            select: { action: true, createdAt: true },
          },
        },
      })),
    };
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
        db.event.create({
          data: { ownerId: session.ownerId, action: "Signed out" },
        }),
      ]);
    cookie(res, "");
    return { ok: true };
  }
  private async master(req: IncomingMessage) {
    if ((await current(req))?.ownerId !== id) throw new ForbiddenException();
  }
  @Get("registrations")
  @Header("Cache-Control", "no-store")
  async registrations(@Req() req: IncomingMessage) {
    await this.master(req);
    return db.owner.findMany({
      where: { id: { not: id }, deletedAt: null },
      orderBy: [{ access: "asc" }, { createdAt: "desc" }],
      select: { id: true, email: true, access: true, createdAt: true },
    });
  }
  @Post("review")
  async review(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    await this.master(req);
    const target = body?.id,
      access = body?.access;
    if (
      typeof target !== "string" ||
      target === id ||
      !(access === "APPROVED" || access === "REJECTED")
    )
      throw new BadRequestException();
    await db.$transaction(async (tx) => {
      const result = await tx.owner.updateMany({
        where: { id: target, access: "PENDING", deletedAt: null },
        data: { access },
      });
      if (!result.count) throw new ConflictException();
      await tx.event.createMany({
        data: [
          { ownerId: id, action: access + " registration " + target },
          { ownerId: target, action: "Registration " + access.toLowerCase() },
        ],
      });
    });
    return { ok: true };
  }
  @Post()
  @Header("Cache-Control", "no-store")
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
    const now = Date.now();
    for (const [key, times] of attempts)
      if (times[times.length - 1] <= now - 60000) attempts.delete(key);
    const bucket = digest(email);
    const recent = (attempts.get(bucket) || []).filter((t) => now - t < 60000);
    if (recent.length >= 8 || running >= 2 || attempts.size >= 2000)
      throw new HttpException("Please wait a minute", 429);
    attempts.set(bucket, [...recent, now]);
    if (body.setup) {
      const expected = process.env.TIK_SETUP_CODE;
      if (
        !expected ||
        expected.length < 24 ||
        typeof body.setupCode !== "string" ||
        !timingSafeEqual(
          Buffer.from(digest(expected)),
          Buffer.from(digest(body.setupCode)),
        )
      )
        throw new ForbiddenException("SETUP_CODE");
    }
    running++;
    try {
      const register = body.register === true;
      const owner = await db.owner.findUnique({ where: { email } });
      if (body.setup || register) {
        if (
          owner ||
          (body.setup && register) ||
          body.setup === Boolean(await db.owner.count())
        )
          throw new ConflictException();
      }
      const [salt, hash] = owner?.passwordHash.split(":") ?? [
        randomBytes(16).toString("hex"),
        "",
      ];
      const key = await derive(password, salt);
      if (register) {
        await db.owner.create({
          data: {
            id: randomUUID(),
            email,
            passwordHash: salt + ":" + key.toString("hex"),
            organization: { create: { name: "TikControl" } },
            events: { create: { action: "Registration requested" } },
          },
        });
        return { pending: true };
      }
      if (owner?.deletedAt) throw new UnauthorizedException();
      if (!owner && !body.setup) throw new UnauthorizedException();
      if (
        owner &&
        (!timingSafeEqual(key, Buffer.from(hash, "hex")) ||
          owner.email !== email)
      ) {
        await db.event.create({
          data: { ownerId: owner.id, action: "Sign-in failed" },
        });
        throw new UnauthorizedException();
      }
      if (owner && owner.access !== "APPROVED")
        throw new ForbiddenException(owner.access);
      const ownerId = owner?.id ?? id;
      const otp =
        owner?.id === id && process.env.TIK_MASTER_TOTP
          ? step(process.env.TIK_MASTER_TOTP, body.otp)
          : null;
      const token = randomBytes(32).toString("hex");
      await db.$transaction(async (tx) => {
        if (
          otp !== null &&
          !(
            await tx.owner.updateMany({
              where: { id, otpStep: { lt: otp } },
              data: { otpStep: otp },
            })
          ).count
        )
          throw new UnauthorizedException();
        if (!owner)
          await tx.owner.create({
            data: {
              id,
              access: "APPROVED",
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
            ownerId,
            digest: digest(token),
            expiresAt: new Date(Date.now() + ttl * 1000),
          },
        });
        await tx.event.create({
          data: { ownerId, action: owner ? "Signed in" : "Owner created" },
        });
      });
      attempts.delete(bucket);
      cookie(res, token);
      if (
        process.env.CODEX_PREVIEW_HOST &&
        req.headers["x-tik-preview"] === "1"
      )
        return { ok: true, previewSession: token };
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

export async function licensed(req: IncomingMessage) {
  const session = await current(req);
  if (
    session &&
    session.ownerId !== id &&
    !(await db.owner.count({
      where: {
        id: session.ownerId,
        activatedAt: { not: null },
        OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
        deletedAt: null,
      },
    }))
  )
    throw new ForbiddenException();
  return session;
}
