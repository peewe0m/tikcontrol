import { useState, useEffect, useCallback } from "react";
import { Router } from "lucide-react";
type Reading = {
  identity: string;
  model: string;
  version: string;
  uptime: string;
  cpu: number;
  total: number;
  free: number;
  active: number;
  profiles: number;
  queues: number;
  dhcp: number;
  interfaces: {
    name: string;
    running: boolean;
    rxMbps: number | null;
    txMbps: number | null;
  }[];
};
type Result = {
  router: null | {
    name: string;
    problem: string | null;
    observedAt: string | null;
    snapshot: Reading | null;
  };
  stale: boolean;
};
export function useRouterStatus() {
  const [data, set] = useState<Result>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await api("router", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (r.status === 401) {
        location.reload();
        return;
      }
      if (!r.ok) throw Error();
      set(await r.json());
    } catch {
      set(undefined);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(load, 8000);
    return () => clearInterval(timer);
  }, [load]);
  const router = data?.router;
  const state = !data
    ? "Unavailable"
    : !router
      ? "Not connected"
      : router.problem
        ? "Check connection"
        : !router.snapshot
          ? "Checking…"
          : data.stale
            ? "Stale"
            : "Online";
  async function send(name?: string) {
    wait(true);
    warn("");
    try {
      const r = await api("router" + (name ? "" : "/check"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-TikControl": "1" },
        body: JSON.stringify({ name }),
      });
      if (!r.ok)
        warn(
          r.status === 400
            ? "Use letters, numbers, spaces, dots, hyphens or underscores."
            : "Could not queue the request. Check your session.",
        );
      await load();
    } catch {
      warn("Connection interrupted. Try again.");
    } finally {
      wait(false);
    }
  }
  return {
    router,
    state,
    send,
    error,
    busy,
    live: data?.stale ? null : router?.snapshot,
  };
}
export function Monitor({
  status,
}: {
  status: ReturnType<typeof useRouterStatus>;
}) {
  const { router, state, error, busy, send } = status;
  const s = router?.snapshot;
  return (
    <div className="monitor">
      <div className="service">
        <Router />
        <div>
          {router?.name || "RouterOS 7"}
          <small>{state} · Read only</small>
        </div>
      </div>
      {router === null && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(String(new FormData(e.currentTarget).get("name")));
          }}
        >
          <label>
            Router name
            <input name="name" defaultValue="RB4011" required maxLength={48} />
          </label>
          <p>
            Register one router for this workspace. Monitoring starts when the
            worker has a private connection and a read-only account.
          </p>
          <button className="refresh" disabled={busy}>
            Register router
          </button>
        </form>
      )}
      {router === undefined && (
        <p>Waiting for the monitoring API. Retrying automatically.</p>
      )}
      {router?.problem && (
        <>
          <p role="status">{router.problem}</p>
          <button className="refresh" disabled={busy} onClick={() => send()}>
            Retry connection
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {s && (
        <>
          <p>
            {status.live ? "Updated" : "Last successful reading"} ·{" "}
            {new Date(router.observedAt!).toLocaleString()}
          </p>
          <h3>
            {s.identity} · {s.model}
          </h3>
          {Object.entries({
            RouterOS: s.version,
            Uptime: s.uptime,
            CPU: s.cpu + "%",
            "Memory used":
              Math.round((s.total - s.free) / 1048576) +
              " / " +
              Math.round(s.total / 1048576) +
              " MiB",
            "Active hotspot sessions": s.active,
            "Hotspot profiles": s.profiles,
            "Simple queues": s.queues,
            "DHCP servers": s.dhcp,
          }).map(([k, v]) => (
            <div className="line" key={k}>
              <small>{k}</small>
              {v}
            </div>
          ))}
          <h3>Interface traffic</h3>
          <small>Receive / transmit · Mbps</small>
          {s.interfaces.map((i) => (
            <div key={i.name} className="line">
              <small>
                {i.name} · {i.running ? "Up" : "Down"}
              </small>
              {i.rxMbps ?? "—"} / {i.txMbps ?? "—"}
            </div>
          ))}
          <p>Rates require two readings. A dash means no reliable rate yet.</p>
        </>
      )}
      <details>
        <summary>Connection requirements</summary>
        <p>
          Configure ROUTER_IP, ROUTER_USER and ROUTER_PASSWORD_FILE on the
          worker. Use a private LAN or VPN with trusted HTTPS. Keep credentials
          out of the preview and chat.
        </p>
      </details>
    </div>
  );
}

import { api } from "./session";
