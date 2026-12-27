import { HotspotCheckout } from "./checkout";
import { Team } from "./team";
import { Branches } from "./branches";
import { Commercial } from "./commercial";
import { RouterController } from "./router";
import "dotenv/config";
import "reflect-metadata";
import {
  Controller,
  Module,
  Get,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { db, licensed, Auth } from "./auth";
import { Req, UnauthorizedException, Header } from "@nestjs/common";
import type { IncomingMessage } from "node:http";
@Controller("api/v1")
class HealthController {
  @Get("health")
  @Header("Cache-Control", "no-store")
  async health(@Req() req: IncomingMessage) {
    if (!(await licensed(req))) throw new UnauthorizedException();
    let beat;
    try {
      beat = await db.heartbeat.findUnique({ where: { id: "worker" } });
    } catch {
      throw new ServiceUnavailableException({ database: false, worker: null });
    }
    if (!beat || Date.now() - beat.seenAt.getTime() > 20000)
      throw new ServiceUnavailableException({ database: true, worker: false });
    return { database: true, worker: true };
  }
}
@Module({
  controllers: [
    HotspotCheckout,
    Team,
    HealthController,
    Auth,
    RouterController,
    Commercial,
    Branches,
  ],
})
class ApiModule {}
async function start() {
  const origin = process.env.PUBLIC_ORIGIN;
  if (
    origin &&
    (!origin.startsWith("https://") ||
      new URL(origin).origin !== origin ||
      process.env.CODEX_PREVIEW_HOST)
  )
    throw Error("Use one canonical HTTPS PUBLIC_ORIGIN without preview mode.");
  const app = await NestFactory.create(ApiModule);
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  app.use(
    (
      _req: IncomingMessage,
      res: import("node:http").ServerResponse,
      next: () => void,
    ) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      next();
    },
  );
  await app.listen(Number(process.env.API_PORT || 4000), "127.0.0.1");
}
void start();
