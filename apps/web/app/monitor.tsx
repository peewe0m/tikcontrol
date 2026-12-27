import { useRef, useState, useEffect, useCallback } from "react";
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
  fleet: {
    id: string;
    name: string;
    failures: number;
    observedAt: string | null;
  }[];
  router: null | {
    id: string;
    timeline: { at: number; event: string }[];
    rates: { at: number; ports: Reading["interfaces"] }[];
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
    method:
      path === "reading" ||
      path === "members" ||
      path === "sales" ||
      path === "configuration" ||
      path === "queues" ||
      ["filter", "nat", "hotspot"].includes(path) ||
      path === "network" ||
      path === "dns"
        ? "GET"
        : "POST",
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
  const [pairing, setPairing] = useState(false);
  async function pair(code: string) {
    if (pairing || token) return;
    if (!/^\d{8}$/.test(code)) {
      warn("Enter all 8 digits from PowerShell.");
      return;
    }
    setPairing(true);
    wait(true);
    warn("");
    try {
      const result = await requestLocal("pair", code);
      if (!/^[a-f0-9]{64}$/.test(result.token)) throw Error();
      connect(result.token);
      fail(false);
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      const messages: Record<string, string> = {
        "403":
          "The connector rejected this code. Check the digits. If the code is over five minutes old or has already been used, restart the connector.",
        "409":
          "This connector is already paired. Stop it with Ctrl+C and run it again for a new code.",
        "410":
          "The code expired. Stop the connector with Ctrl+C and run it again.",
        "429":
          "Too many incorrect attempts. Restart the connector to get a new code.",
        "401": "Incorrect code. Check the eight digits in PowerShell.",
      };
      warn(
        messages[reason] ??
          "This tab could not reach the connector. Keep PowerShell running. Open TikControl directly in Edge or Chrome on the same PC and allow Local network access in site permissions.",
      );
    } finally {
      setPairing(false);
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
      } catch (e) {
        if (!stopped && e instanceof Error && e.message === "410") {
          connect("");
          update(null);
          warn("Local pairing expired. Restart the connector and pair again.");
          return;
        }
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

  const [selected, selectRouter] = useState("");
  const [data, set] = useState<Result>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const epoch = useRef(0);
  const load = useCallback(async () => {
    const seq = ++epoch.current;
    try {
      const r = await api("router?id=" + selected, {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (r.status === 401) {
        location.reload();
        return;
      }
      if (!r.ok) throw Error();
      const next = await r.json();
      if (seq === epoch.current) set(next);
    } catch {
      if (seq === epoch.current) set(undefined);
    }
  }, [selected]);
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
        body: JSON.stringify(name ? { name } : { id: router?.id }),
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
    fleet: data?.fleet,
    selectRouter,
    state,
    send,
    error,
    busy,
    pair,
    download,
    disconnect,
    pairing,
    paired: !!token,
    inspectConfig: (kind: string) =>
      requestLocal(
        ["filter", "nat", "hotspot"].includes(kind)
          ? kind
          : kind === "dns"
            ? "dns"
            : kind === "address" || kind === "dhcp"
              ? "network"
              : kind === "queue"
                ? "queues"
                : "configuration",
        token,
      ),
    readMembers: useCallback(() => requestLocal("members", token), [token]),
    readSales: useCallback(() => requestLocal("sales", token), [token]),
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
  const [digits, edit] = useState("");
  const [page, setPage] = useState("");
  useEffect(() => {
    setPage(location.origin);
  }, []);
  useEffect(() => {
    if (status.paired) edit("");
  }, [status.paired]);
  const feedback = useCallback((el: HTMLParagraphElement | null) => {
    if (el) el.scrollIntoView({ block: "nearest" });
  }, []);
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
        <>
          <label>
            Registered routers
            <select
              disabled={status.paired || busy}
              value={router.id}
              onChange={(e) => status.selectRouter(e.target.value)}
            >
              {status.fleet?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ·{" "}
                  {r.failures
                    ? "Connection failed"
                    : !r.observedAt
                      ? "No worker reading"
                      : Date.now() - Date.parse(r.observedAt) > 45000
                        ? "Stale"
                        : "Online"}
                </option>
              ))}
            </select>
          </label>
          <p>Worker ID · {router.id}</p>
          {status.paired && (
            <p>
              Showing the paired PC reading. Disconnect before switching
              routers.
            </p>
          )}
          <details>
            <summary>Worker alerts and bandwidth history</summary>
            {!router.timeline.length && <p>No recorded connection changes.</p>}
            {router.timeline.map((t) => (
              <p key={t.at}>
                {new Date(t.at).toLocaleString()} · {t.event}
              </p>
            ))}
            {router.rates.map((t) => (
              <p key={t.at}>
                {new Date(t.at).toLocaleTimeString()} ·{" "}
                {t.ports
                  .map(
                    (p) =>
                      p.name +
                      " ↓" +
                      (p.rxMbps ?? "—") +
                      " ↑" +
                      (p.txMbps ?? "—"),
                  )
                  .join(" · ")}{" "}
                Mbps
              </p>
            ))}
          </details>
        </>
      )}
      {router !== undefined && !status.paired && (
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
          <h3>2 · Download the Windows controller</h3>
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
            Confirm the router details once, enter your read-only password and
            select Remember on this PC. Windows protects the verified profile
            for your account. On later launches, leave the password blank and
            choose Continue.
          </p>
          <details>
            <summary>Windows startup and read-only checks</summary>
            <p>
              Choose Start at Windows sign-in from the controller menu or use
              the command below. Select Forget saved profile to remove the
              connection.
            </p>
            <code className="run">
              node "$HOME\Downloads\TikControl.cjs" --install-startup
            </code>
            <p>
              Use --remove-startup to undo, or --check to test read access
              without starting a pairing session. Use --acceptance to record
              completed lab checks in a local JSON report.
            </p>
          </details>
          <h3>4 · Pair this tab</h3>
          <p>
            Keep the controller window open on this PC. Enter the code, then
            click Pair or press Enter. Allow local network access when prompted.
          </p>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void status.pair(digits);
            }}
          >
            <label>
              8-digit code from the connector
              <input
                name="code"
                inputMode="numeric"
                autoComplete="off"
                value={digits}
                disabled={busy}
                onChange={(e) => edit(e.target.value.replace(/[\s-]/g, ""))}
                placeholder="Enter pairing code"
              />
            </label>
            {error && (
              <p className="pairNote" role="alert" ref={feedback} key={error}>
                {error}
              </p>
            )}
            <button
              type="submit"
              className="refresh"
              disabled={busy}
              aria-busy={status.pairing}
            >
              {status.pairing
                ? "Connecting to this PC…"
                : "Pair and test connection"}
            </button>
            <p role="status" aria-live="polite">
              {status.pairing
                ? "Waiting for the local connector (up to 15 seconds)…"
                : /^\d{8}$/.test(digits)
                  ? "8 digits entered. Click Pair and test connection."
                  : digits.length + " of 8 digits"}
            </p>
          </form>
          {page && (
            <a
              className="openLocal"
              target="_blank"
              rel="noopener noreferrer"
              href={page}
            >
              Open TikControl in a separate tab ↗
            </a>
          )}
          <p>
            Readings stay in this tab. Restart the connector to pair after a
            reload.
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
          <p role="status" className="pairNote" ref={feedback} key={state}>
            {router?.problem ||
              (status.live
                ? "Connected · Live readings every 16 seconds"
                : "Paired · Loading router readings…")}
          </p>
          <button className="mode" onClick={status.disconnect}>
            Disconnect local connector
          </button>
        </>
      )}
      {!router && error && <p role="alert">{error}</p>}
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
