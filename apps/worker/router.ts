import { get } from "node:https";
import { isIPv4 } from "node:net";
import { readFile } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";

class Notice extends Error {}
type Row = Record<string, string>;
type Reader = (path: string) => Promise<Row[]>;
export function privateIP(ip: string) {
  return isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}
export async function transport(
  localPassword?: string,
  settings: NodeJS.ProcessEnv = process.env,
  verifiedCA?: Buffer,
): Promise<Reader> {
  const {
    ROUTER_IP: host = "",
    ROUTER_USER: user,
    ROUTER_PASSWORD_FILE: file,
    ROUTER_PORT = "443",
    ROUTER_CA_FILE,
  } = settings;
  const port = Number(ROUTER_PORT);
  if (
    !privateIP(host) ||
    !user ||
    (!file && !localPassword) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Notice(
      "Private router connection is not configured on the worker.",
    );
  const password =
    localPassword ?? (await readFile(file!, "utf8")).replace(/\r?\n$/, "");
  if (!password) throw new Notice("Missing router secret.");
  const ca =
    verifiedCA ?? (ROUTER_CA_FILE ? await readFile(ROUTER_CA_FILE) : undefined);
  return (path) =>
    new Promise((resolve, reject) => {
      const request = get(
        {
          host,
          port,
          ca,
          rejectUnauthorized: true,
          path: "/rest/" + path,
          auth: user + ":" + password,
          signal: AbortSignal.timeout(6000),
        },
        (res) => {
          res.on("error", reject);
          if (res.statusCode !== 200) {
            res.resume();
            return reject(
              new Notice(
                res.statusCode === 401 || res.statusCode === 403
                  ? "Router denied read access."
                  : "RouterOS REST unavailable. Check version and HTTPS service.",
              ),
            );
          }
          let size = 0;
          const parts: Buffer[] = [];
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > 2_000_000) {
              res.destroy(new Error("Response too large"));
              return;
            }
            parts.push(chunk);
          });
          res.on("end", () => {
            try {
              const rows = JSON.parse(Buffer.concat(parts).toString());
              if (!Array.isArray(rows)) {
                if (
                  (path.startsWith("system/") ||
                    path.startsWith("ip/dns?") ||
                    /\/\*[0-9a-f]+(?:\?|$)/i.test(path)) &&
                  rows &&
                  typeof rows === "object"
                )
                  return resolve([rows]);
                throw new Error();
              }
              resolve(rows);
            } catch {
              reject(new Notice("Unexpected RouterOS response."));
            }
          });
        },
      );
      request.on("error", reject);
    });
}
function number(value: string) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value))
    throw new Notice("Invalid RouterOS metric.");
  return +value;
}
function label(value: string) {
  if (typeof value !== "string" || !value.length || value.length > 256)
    throw new Notice("Incomplete RouterOS response.");
  return value;
}
export async function inspect(
  read: Reader,
  previous: unknown,
  now = Date.now(),
) {
  const [r] = await read(
    "system/resource?.proplist=board-name,version,uptime,cpu-load,free-memory,total-memory",
  );
  if (!/^7\./.test(r?.version))
    throw new Notice("Monitoring requires RouterOS 7.");
  const total = number(r["total-memory"]),
    free = number(r["free-memory"]),
    cpu = number(r["cpu-load"]);
  if (!total || free > total || cpu > 100)
    throw new Notice("Invalid resource usage.");
  const [[identity], ports, sessions, profiles, queues, dhcp] =
    await Promise.all([
      read("system/identity?.proplist=name"),
      read("interface?.proplist=name,running,rx-byte,tx-byte"),
      read("ip/hotspot/active?.proplist=uptime"),
      read("ip/hotspot/user/profile?.proplist=name"),
      read("queue/simple?.proplist=.id"),
      read("ip/dhcp-server?.proplist=.id"),
    ]);
  const last = previous as {
    time: number;
    interfaces: { name: string; rx: number; tx: number }[];
  } | null;
  const previousPorts = new Map(last?.interfaces.map((p) => [p.name, p]));
  const seconds = (now - (last?.time ?? 0)) / 1000;
  return {
    time: now,
    identity: label(identity.name),
    model: label(r["board-name"]),
    version: label(r.version),
    uptime: label(r.uptime),
    cpu,
    total,
    free,
    active: sessions.length,
    profiles: profiles.length,
    queues: queues.length,
    dhcp: dhcp.length,
    interfaces: ports.map((port) => {
      const name = label(port.name),
        rx = number(port["rx-byte"]),
        tx = number(port["tx-byte"]);
      const old = previousPorts.get(name);
      const rate = (n: number, before?: number) =>
        before !== undefined && n >= before && seconds > 0 && seconds < 90
          ? Math.round(((n - before) * 8) / seconds / 1000) / 1000
          : null;
      return {
        name,
        running: port.running === "true",
        rx,
        tx,
        rxMbps: rate(rx, old?.rx),
        txMbps: rate(tx, old?.tx),
      };
    }),
  };
}
export function transition(
  router: { failures: number; timeline?: unknown },
  failed: boolean,
) {
  const prior = Array.isArray(router.timeline) ? router.timeline : [];
  if (router.failures > 0 === failed) return prior;
  return [
    { at: Date.now(), event: failed ? "Connection failed" : "Recovered" },
    ...prior,
  ].slice(0, 50);
}
export async function poll(db: PrismaClient, connect?: () => Promise<Reader>) {
  const mapFile = process.env.TIK_ROUTER_MAP;
  const map: Record<string, NodeJS.ProcessEnv> = mapFile
    ? JSON.parse(await readFile(mapFile, "utf8"))
    : {};
  const legacy =
    mapFile || connect
      ? null
      : await db.router.findFirst({
          where: { organization: { owner: { id: "primary" } } },
          orderBy: { createdAt: "asc" },
          select: { id: true },
        });
  const router = await db.router.findFirst({
    where: {
      nextPoll: { lte: new Date() },
      id: { in: legacy ? [legacy.id] : Object.keys(map) },
    },
    orderBy: { nextPoll: "asc" },
  });
  if (!router) return;
  const claim = await db.router.updateMany({
    where: { id: router.id, nextPoll: router.nextPoll },
    data: { nextPoll: new Date(Date.now() + 30000) },
  });
  if (!claim.count) return;
  try {
    const snapshot = await inspect(
      connect
        ? await connect()
        : await transport(
            undefined,
            mapFile ? (map[router.id] ?? {}) : process.env,
          ),
      router.snapshot,
    );
    if (
      mapFile &&
      map[router.id]?.EXPECTED_IDENTITY &&
      snapshot.identity !== map[router.id].EXPECTED_IDENTITY
    )
      throw new Notice("Unexpected router identity. Check worker mapping.");
    await db.router.update({
      where: { id: router.id },
      data: {
        timeline: transition(router, false),
        rates: [
          {
            at: snapshot.time,
            ports: snapshot.interfaces
              .slice(0, 32)
              .map(({ name, rxMbps, txMbps }) => ({ name, rxMbps, txMbps })),
          },
          ...(Array.isArray(router.rates) ? router.rates : []),
        ].slice(0, 60),
        snapshot,
        observedAt: new Date(snapshot.time),
        nextPoll: new Date(Date.now() + 15000),
        failures: 0,
        problem: null,
      },
    });
  } catch (e) {
    const problem =
      e instanceof Notice
        ? e.message
        : "Connection failed. Check the private route, secret file and TLS certificate.";
    await db.router.update({
      where: { id: router.id },
      data: {
        timeline: transition(router, true),
        problem,
        failures: { increment: 1 },
        nextPoll: new Date(
          Date.now() + 15000 * 2 ** Math.min(4, router.failures),
        ),
      },
    });
  }
}
