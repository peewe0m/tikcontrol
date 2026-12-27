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
  controllers: [HealthController, Auth, RouterController, Commercial, Branches],
})
class ApiModule {}
async function start() {
  const app = await NestFactory.create(ApiModule);
  await app.listen(Number(process.env.API_PORT || 4000), "127.0.0.1");
}
void start();
