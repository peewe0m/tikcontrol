import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  randomUUID,
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import type { Checkout, PrismaClient } from "@prisma/client";
import { licensed, db, mutation } from "./auth";
import { seconds } from "../web/app/voucher-model";
import { transport } from "../worker/router";

function settings() {
  const {
    TIK_GCASH_KEY: key = "",
    TIK_GCASH_SEAL: secret = "",
    TIK_GCASH_ROUTER: router = "",
    TIK_GCASH_BRANCH: branchId = "",
    TIK_ROUTER_MAP: map = "",
  } = process.env;
  if (
    !/^sk_live_[a-zA-Z0-9]+$/.test(key) ||
    key === process.env.PAYMONGO_SECRET_KEY ||
    !/^[0-9a-f]{64}$/.test(secret) ||
    !router ||
    !branchId ||
    !map
  )
    return null;
  return { key, router, branchId, map, secret: Buffer.from(secret, "hex") };
}
async function permitted(req: IncomingMessage) {
  const session = await licensed(req);
  if (!session) throw new ForbiddenException();
  const config = settings();
  if (!config) return null;
  const branch = await db.branch.findFirst({
    where: {
      id: config.branchId,
      organization: {
        owner: { id: session.ownerId },
        routers: { some: { id: config.router } },
      },
    },
  });
  return branch ? config : null;
}
export function seal(secret: Buffer, id: string, code: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    iv,
    cipher.update(code, "ascii"),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
export function unseal(secret: Buffer, row: Pick<Checkout, "id" | "sealed">) {
  const bytes = Buffer.from(row.sealed, "base64"),
    cipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(row.id));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([
    cipher.update(bytes.subarray(12, -16)),
    cipher.final(),
  ]).toString("ascii");
}
export async function unused(
  read: Awaited<ReturnType<typeof transport>>,
  expected: string,
  code: string,
) {
  if (
    !expected ||
    !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/.test(code) ||
    (await read("system/identity?.proplist=name"))[0]?.name !== expected
  )
    throw new BadRequestException();
  const rows = await read(
    "ip/hotspot/user?.proplist=name,comment,disabled,uptime,limit-uptime,bytes-in,bytes-out,limit-bytes-total,limit-bytes-in,limit-bytes-out",
  );
  const found = rows.filter((r) => r.name === code),
    u = found[0];
  const cents = Number(
      /^TC9:[a-f0-9-]{36}:\d{1,3}:(\d{1,8})$/.exec(u?.comment || "")?.[1],
    ),
    minutes = seconds(u?.["limit-uptime"] || "") / 60;
  if (
    found.length !== 1 ||
    u.disabled !== "false" ||
    seconds(u.uptime) !== 0 ||
    Number(u["bytes-in"]) !== 0 ||
    Number(u["bytes-out"]) !== 0 ||
    ["total", "in", "out"].some(
      (k) => Number(u["limit-bytes-" + k] ?? 0) !== 0,
    ) ||
    !Number.isSafeInteger(minutes) ||
    minutes < 1 ||
    !Number.isSafeInteger(cents) ||
    cents < 100 ||
    (await read("ip/hotspot/active?.proplist=user")).some(
      (r) => r.user === code,
    )
  )
    throw new ConflictException();
  return { minutes, cents };
}
async function provider(key: string, path: string, body?: object) {
  try {
    const response = await fetch(
      "https://api.paymongo.com/v1/checkout_sessions" + path,
      {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Basic " + Buffer.from(key + ":").toString("base64"),
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    if (!response.ok) throw Error();
    return (await response.json()).data;
  } catch {
    throw new ServiceUnavailableException();
  }
}
export async function settle(client: PrismaClient, order: Checkout, data: any) {
  const a = data?.attributes,
    p = a?.payments?.[0],
    v = p?.attributes;
  if (
    !order.provider ||
    data?.id !== order.provider ||
    data.type !== "checkout_session" ||
    a?.reference_number !== order.id ||
    a.livemode !== true ||
    a.payments?.length !== 1 ||
    p?.type !== "payment" ||
    !/^pay_[A-Za-z0-9]{8,80}$/.test(p.id) ||
    v?.status !== "paid" ||
    v.livemode !== true ||
    v.source?.type !== "gcash" ||
    v.currency !== "PHP" ||
    v.amount !== order.cents ||
    v.amount_refunded !== 0 ||
    v.refunded_at ||
    v.refunds?.length ||
    !Number.isSafeInteger(v.paid_at) ||
    v.paid_at <= 0 ||
    v.paid_at * 1000 > Date.now() + 300000
  )
    throw new ConflictException();
  const paidAt = new Date(v.paid_at * 1000),
    payment = p.id.toUpperCase();
  await client.$transaction(
    async (tx) => {
      const changed = await tx.checkout.updateMany({
        where: { id: order.id, payment: null, provider: order.provider },
        data: { payment, paidAt },
      });
      if (!changed.count) {
        if (
          (await tx.checkout.findUniqueOrThrow({ where: { id: order.id } }))
            .payment !== payment
        )
          throw new ConflictException();
        return;
      }
      if (await tx.payment.findUnique({ where: { reference: payment } }))
        throw new ConflictException();
      await tx.branchSale.create({
        data: {
          branchId: order.branchId,
          source: "gcash",
          day: new Date(+paidAt + 28800000).toISOString().slice(0, 10),
          observedAt: paidAt,
          cents: order.cents,
          reference: payment,
          dedupe: "gcash/" + payment,
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
}
@Controller("api/v1/checkout")
export class HotspotCheckout {
  @Get()
  async list(@Req() req: IncomingMessage) {
    const config = await permitted(req);
    if (!config) return { enabled: false };
    return {
      enabled: true,
      branchId: config.branchId,
      orders: await db.checkout.findMany({
        where: { branchId: config.branchId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          minutes: true,
          cents: true,
          createdAt: true,
          link: true,
          paidAt: true,
        },
      }),
    };
  }
  @Post()
  async handle(
    @Req() req: IncomingMessage,
    @Body() body: Record<string, unknown>,
  ) {
    mutation(req);
    const config = await permitted(req);
    if (!config) throw new ForbiddenException();
    const { key, secret, branchId } = config;
    if (
      body?.action === "check" &&
      typeof body.id === "string" &&
      /^[a-f0-9-]{36}$/.test(body.id)
    ) {
      const order = await db.checkout.findFirst({
        where: { branchId, id: body.id },
      });
      if (!order?.provider) throw new ConflictException();
      const code = unseal(secret, order);
      await settle(db, order, await provider(key, "/" + order.provider));
      return { code };
    }
    if (
      body?.action !== "create" ||
      typeof body.code !== "string" ||
      !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{16}$/.test(body.code)
    )
      throw new BadRequestException();
    const code = body.code,
      connection = JSON.parse(await readFile(config.map, "utf8"))[
        config.router
      ];
    if (connection?.BRANCH_ID !== branchId) throw new ForbiddenException();
    const { minutes, cents } = await unused(
      await transport(undefined, connection),
      connection.EXPECTED_IDENTITY,
      code,
    );
    if (body.minutes !== minutes || body.cents !== cents)
      throw new ConflictException();
    const id = randomUUID(),
      codeHash = createHash("sha256").update(code).digest("hex");
    try {
      await db.checkout.create({
        data: {
          id,
          branchId,
          codeHash,
          sealed: seal(secret, id, code),
          minutes,
          cents,
        },
      });
    } catch {
      throw new ConflictException();
    }
    const session = await provider(key, "", {
      data: {
        attributes: {
          reference_number: id,
          payment_method_types: ["gcash"],
          line_items: [
            {
              amount: cents,
              currency: "PHP",
              name: "Hotspot voucher - " + minutes + " min",
              quantity: 1,
            },
          ],
        },
      },
    });
    if (
      !/^cs_[a-zA-Z0-9]+$/.test(session?.id) ||
      session?.attributes?.livemode !== true ||
      session.attributes.reference_number !== id ||
      !/^https:\/\/[a-zA-Z0-9.-]+\.paymongo\.com\//.test(
        session.attributes.checkout_url,
      )
    )
      throw new ServiceUnavailableException();
    await db.checkout.update({
      where: { id },
      data: { provider: session.id, link: session.attributes.checkout_url },
    });
    return { ok: true };
  }
}
