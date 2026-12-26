import "dotenv/config";
import "reflect-metadata";
import {
  Controller,
  Module,
  Get,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
@Controller("api/v1")
class HealthController {
  @Get("health")
  async health() {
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
@Module({ controllers: [HealthController] })
class ApiModule {}
async function start() {
  const app = await NestFactory.create(ApiModule);
  await app.listen(4000, "127.0.0.1");
}
void start();
