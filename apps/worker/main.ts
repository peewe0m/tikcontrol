import "dotenv/config";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function beat() {
  try {
    await db.heartbeat.upsert({
      where: { id: "worker" },
      create: { id: "worker" },
      update: { seenAt: new Date() },
    });
  } catch {
    console.error("Worker heartbeat failed. Retrying in five seconds.");
  }
  setTimeout(beat, 5000);
}
void beat();

import { poll } from "./router";
async function monitor() {
  try {
    await poll(db);
  } catch {
    console.error("Router polling unavailable.");
  }
  setTimeout(monitor, 3000);
}
void monitor();
import { syncCounters } from "./sales";
async function counterLoop() {
  try {
    await syncCounters(db);
  } catch {
    console.error("Check worker router map.");
  }
  setTimeout(counterLoop, 60000);
}
void counterLoop();
