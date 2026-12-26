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
const bridge = "http://127.0.0.1:47831/";
async function requestLocal(path: string, proof: string) {
  const response = await fetch(bridge + path, {
    method: path === "reading" ? "GET" : "POST",
    headers: { "X-Tik-Local": proof },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}
export function useRouterStatus() {
  const [token, connect] = useState("");
  const [reading, update] = useState<(Reading & { time: number }) | null>(null);
  const [lost, fail] = useState(false);
  async function pair(code: string) {
    wait(true);
    warn("");
    try {
      const result = await requestLocal("pair", code);
      if (!/^[a-f0-9]{64}$/.test(result.token)) throw Error();
      connect(result.token);
      fail(false);
    } catch (e) {
      warn(
        e instanceof Error && e.message === "403"
          ? "Code incorrect, used or expired. Restart the connector for a fresh code."
          : "Open the preview in a separate Edge or Chrome tab on the connector PC and allow local network access. Check that the connector is running.",
      );
    } finally {
      wait(false);
    }
  }
  function disconnect() {
    void requestLocal("disconnect", token).catch(() => {});
    connect("");
    update(null);
    fail(false);
    warn("");
  }
  useEffect(() => {
    if (!token) return;
    let stopped = false;
    async function sync() {
      try {
        const result = await requestLocal("reading", token);
        if (!stopped) {
          update(result);
          fail(false);
        }
      } catch {
        if (!stopped) fail(true);
      }
    }
    void sync();
    const timer = setInterval(sync, 16000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [token]);
  async function download() {
    try {
      const response = await fetch("/tikcontrol-connector.txt", {
        cache: "no-store",
      });
      const source = await response.text();
      if (!response.ok || !source.includes("__TIKCONTROL_ORIGIN__"))
        throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([source.replace("__TIKCONTROL_ORIGIN__", location.origin)], {
          type: "application/octet-stream",
        }),
      );
      link.download = "TikControl.cjs";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      warn("");
    } catch {
      warn("Connector download failed. Refresh and try again.");
    }
  }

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
  const router =
    token && data?.router
      ? {
          ...data.router,
          snapshot: reading,
          observedAt: reading ? new Date(reading.time).toISOString() : null,
          problem: lost
            ? "Local connector unreachable. Check the terminal or disconnect and pair again."
            : null,
        }
      : data?.router;
  const state =
    token && router
      ? lost
        ? "Local connection lost"
        : reading
          ? "Online · Local"
          : "Testing…"
      : !data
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
    pair,
    download,
    disconnect,
    paired: !!token,
    live: token
      ? lost || !router
        ? null
        : reading
      : data?.stale
        ? null
        : router?.snapshot,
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
      {router !== undefined && (
        <h3>1 · {router ? "Router registered" : "Add router"}</h3>
      )}
      {router && (
        <p>This workspace already has one router. Continue setup below.</p>
      )}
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
          <p>Save a name, then pair the connector on your Windows PC.</p>
          <button className="refresh" disabled={busy}>
            Add router
          </button>
        </form>
      )}
      {router === undefined && (
        <p>Waiting for the monitoring API. Retrying automatically.</p>
      )}
      {router && !status.paired && (
        <>
          <h3>2 · Download the Windows connector</h3>
          <p>
            Use Edge or Chrome on the PC that reached your router. Save the file
            in Downloads. Requires Node.js 24 or later.
          </p>
          <button className="refresh" onClick={status.download}>
            Download TikControl.cjs
          </button>
          <h3>3 · Run in PowerShell</h3>
          <code className="run">node "$HOME\Downloads\TikControl.cjs"</code>
          <p>
            Confirm the private IP, HTTPS port, read-only username and CA file.
            Enter your router password only on your PC. Leave the terminal open.
          </p>
          <h3>4 · Pair this tab</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void status.pair(
                String(new FormData(e.currentTarget).get("code")),
              );
            }}
          >
            <label>
              8-digit code from the connector
              <input
                name="code"
                inputMode="numeric"
                autoComplete="off"
                required
                pattern="[0-9]{8}"
                maxLength={8}
                placeholder="Enter pairing code"
              />
            </label>
            <button className="refresh" disabled={busy}>
              Pair and test connection
            </button>
          </form>
          <p>
            Allow local network access if prompted. Readings stay in this tab.
            Restart the connector to pair after a reload.
          </p>
          {router.problem && (
            <details>
              <summary>Server worker status</summary>
              <p>{router.problem}</p>
              <button
                className="refresh"
                disabled={busy}
                onClick={() => send()}
              >
                Retry server worker
              </button>
            </details>
          )}
        </>
      )}
      {status.paired && (
        <>
          <p>
            {router?.problem || "Paired on this PC · Updates every 16 seconds"}
          </p>
          <button className="mode" onClick={status.disconnect}>
            Disconnect local connector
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
        <summary>Alternative · Private server worker</summary>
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
