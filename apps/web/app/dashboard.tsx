"use client";
import { Team } from "./team";
import { BranchHistory } from "./branches";
import { Members } from "./members";
import { Configuration } from "./configuration";
import { Portal } from "./portal";
import { Vendos } from "./vendos";
import { Sales, useSales, peso } from "./sales";
import { Monitor, useRouterStatus } from "./monitor";
import { UserRound, LogOut } from "lucide-react";
import type { Account } from "./page";
import { Theme } from "./theme";
import { useEffect, useState, useCallback } from "react";
import {
  Activity,
  Database,
  Cpu,
  RefreshCw,
  Server,
  Wifi,
  Router,
  ReceiptText,
  Search,
  LayoutDashboard,
  Users,
  MonitorSmartphone,
  ChartSpline,
  Bell,
  Menu,
  X,
  ChevronRight,
  Wallet,
  Radio,
  ArrowDown,
  ArrowUp,
  Layers,
  Plug,
  Settings2,
} from "lucide-react";
const features = [
  [LayoutDashboard, "Dashboard", ""],
  [
    ChartSpline,
    "Network traffic",
    "Illustrative throughput only. Interface polling requires a read-only router connection.",
  ],
  [
    Users,
    "Hotspot users",
    "Active sessions will appear after connecting the MikroTik router.",
  ],
  [
    MonitorSmartphone,
    "Vendo machines",
    "Device availability requires a verified JuanFi device source.",
  ],
  [
    ReceiptText,
    "Sales reports",
    "JuanFi sales are not connected. No payments have been imported.",
  ],
  [
    Router,
    "MikroTik router",
    "Not connected. This preview has no access to your RB4011.",
  ],
  [Plug, "Connections", "MikroTik router and JuanFi sales are not connected."],
  [
    Settings2,
    "Settings",
    "Control the display of illustrative data on this dashboard.",
  ],
  [Wifi, "Portal editor", "Customize your hotspot pages."],
  [Settings2, "Configuration", "Preview router changes."],
  [ChartSpline, "Branch sales", "Sales history and branch management."],
] as const;
const cards = [
  [Wallet, "Today's sales", "₱2,480", "of ₱3,000 goal", 83],
  [Users, "Active users", "128", "of 160 users", 80],
  [Radio, "Vendos online", "18", "of 20 devices", 90],
  [Cpu, "Router CPU", "24%", "of capacity", 24],
] as const;
const ranges = ["24 hours", "7 days", "30 days"];
const data = [
  [22, 54, 46, 88, 57, 70, 42],
  [35, 63, 40, 57, 92, 55, 72],
  [70, 48, 77, 39, 64, 46, 83],
];
function Traffic({ demo }: { demo: boolean }) {
  const [range, setRange] = useState(0);
  const [index, point] = useState(3);
  const values = [
    data[range],
    data[range].map((_, i) => Math.round(data[range][(i + 2) % 7] * 0.56)),
  ];
  const labels = [
    ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00", "24:00"],
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    ["Day 1", "6", "11", "16", "21", "26", "30"],
  ][range];
  return (
    <section id="traffic">
      <div className="line">
        <h2>Network traffic</h2>
        <select
          aria-label="Traffic period"
          disabled={!demo}
          value={range}
          onChange={(e) => setRange(+e.target.value)}
        >
          {ranges.map((r, i) => (
            <option value={i} key={r}>
              {r}
            </option>
          ))}
        </select>
      </div>
      {demo ? (
        <>
          <div className="legend">
            <ArrowDown />
            Download <ArrowUp />
            Upload <small>Mbps</small>
          </div>
          <div
            className="plot"
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              point(
                Math.max(
                  0,
                  Math.min(
                    6,
                    Math.round((6 * (e.clientX - box.left)) / box.width),
                  ),
                ),
              );
            }}
          >
            {[100, 75, 50, 25, 0].map((n) => (
              <div className="grid" style={{ bottom: n + "%" }} key={n}>
                <small>{n}</small>
              </div>
            ))}
            <svg
              width="100%"
              height="100%"
              viewBox="0 0 600 100"
              preserveAspectRatio="none"
            >
              {values.map((v, k) => {
                const d =
                  "M0 " +
                  (100 - v[0]) +
                  v
                    .slice(1)
                    .map(
                      (n, i) =>
                        " C" +
                        (100 * i + 50) +
                        " " +
                        (100 - v[i]) +
                        " " +
                        (100 * i + 50) +
                        " " +
                        (100 - n) +
                        " " +
                        (100 * i + 100) +
                        " " +
                        (100 - n),
                    )
                    .join("");
                const c = k ? "#d355ff" : "#46caff";
                return (
                  <g key={k}>
                    <defs>
                      <linearGradient id={"g" + k} x2="0" y2="1">
                        <stop stopColor={c} stopOpacity=".55" />
                        <stop offset="1" stopColor={c} stopOpacity=".02" />
                      </linearGradient>
                    </defs>
                    <path d={d + " V100 H0Z"} fill={"url(#g" + k + ")"} />
                    <path
                      d={d}
                      stroke={c}
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                      fill="none"
                    />
                  </g>
                );
              })}
            </svg>
            <div
              className="cursor"
              style={{
                left: (index * 100) / 6 + "%",
                height: values[0][index] + "%",
              }}
            >
              <b
                style={{
                  transform:
                    "translateX(-" +
                    (index === 0 ? 10 : index === 6 ? 95 : 50) +
                    "%)",
                }}
              >
                ↓ {values[0][index]}　↑ {values[1][index]}
              </b>
            </div>
          </div>
          <div className="axis">
            {labels.map((l) => (
              <small key={l}>{l}</small>
            ))}
          </div>
        </>
      ) : (
        <p>Connect a router to see throughput.</p>
      )}
    </section>
  );
}

type Signal = boolean | null;
export function Overview({
  admin,
  account,
  logout,
}: {
  admin: () => void;
  account: Account;
  logout: () => void;
}) {
  const [states, setStates] = useState<Signal[]>([null, null, null]);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    setBusy(true);
    try {
      const response = await api("health", {
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      if (response.status === 401) {
        location.reload();
        return;
      }
      const result = await response.json();
      if (typeof result.database !== "boolean") throw Error();
      setStates([true, result.database, result.worker]);
    } catch {
      setStates([false, null, null]);
    } finally {
      setTime(new Date().toLocaleTimeString());
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, [check]);
  const [demo, show] = useState(process.env.NODE_ENV === "development");
  const status = useRouterStatus();
  const live = status.live;
  const sales = useSales(status);
  useEffect(() => {
    if (status.paired) show(false);
  }, [status.paired]);
  const [menu, toggle] = useState(false);
  const [hidden, collapse] = useState(false);
  const [panel, open] = useState(-1);
  const monitoring = [1, 2, 5, 6].includes(panel);
  const [query, search] = useState("");
  function go(i: number) {
    search("");
    toggle(false);
    open(i === 0 ? -1 : i);
    if (i === 0) window.scrollTo(0, 0);
  }
  const ready = states.every(Boolean);
  const mode = (
    <button className="mode" onClick={() => show(!demo)}>
      {demo ? "Sample data" : "Show sample data"}
      <i className={demo ? "on" : ""} />
    </button>
  );
  return (
    <>
      {menu && (
        <button
          className="shade"
          aria-label="Close menu"
          onClick={() => toggle(false)}
        />
      )}
      <aside className={(menu ? "visible " : "") + (hidden ? "collapsed" : "")}>
        <div className="brand">
          <Layers />
          TikControl
        </div>
        {features.map(([Icon, title], i) => (
          <div key={title}>
            {[0, 4, 6].includes(i) && (
              <label>
                {i === 0 ? "Overview" : i === 4 ? "Management" : "System"}
              </label>
            )}
            <button className={i === 0 ? "active" : ""} onClick={() => go(i)}>
              <Icon />
              {title}
            </button>
          </div>
        ))}
        {account.master && (
          <button onClick={admin}>
            <Users />
            Admin dashboard
          </button>
        )}
        <div className="foot">
          <button onClick={() => go(11)}>
            <UserRound />
            {account.master ? "Master admin" : "My account"}
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button
            className="desktopMenu"
            aria-label="Toggle sidebar"
            aria-expanded={!hidden}
            onClick={() => collapse(!hidden)}
          >
            <Menu />
          </button>
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <div className="search">
            <Search />
            <input
              placeholder="Search dashboard…"
              aria-label="Search dashboard"
              value={query}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") search("");
                if (e.key === "Enter") {
                  const i = features.findIndex((f) =>
                    f[1].toLowerCase().includes(query.toLowerCase()),
                  );
                  if (i >= 0) go(i);
                }
              }}
            />
            {query && (
              <section>
                {features.map(
                  ([, name], i) =>
                    name.toLowerCase().includes(query.toLowerCase()) && (
                      <button key={name} onClick={() => go(i)}>
                        {name}
                      </button>
                    ),
                )}
                <small>No matches</small>
              </section>
            )}
          </div>
          <button
            title="Refresh status"
            aria-label="Refresh status"
            disabled={busy}
            onClick={check}
          >
            <RefreshCw />
          </button>
          <button
            title="Notifications"
            aria-label="Notifications"
            onClick={() => open(12)}
          >
            <Bell />
          </button>
          <button aria-label="Account and activity" onClick={() => go(11)}>
            <UserRound />
          </button>
        </header>
        <article>
          <div className="line">
            <h1>Dashboard</h1>
            {mode}
          </div>
          <button className="routerSetup" onClick={() => go(5)}>
            <Router />
            <span>
              {status.router === null
                ? "Add router"
                : status.router
                  ? live
                    ? "View router"
                    : "Continue router setup"
                  : "MikroTik router"}
              <small>
                {status.router?.name || "RouterOS 7"} · {status.state}
              </small>
            </span>
            <ChevronRight />
          </button>
          <div className="cards">
            {cards.map(([Icon, name, value, caption, n], i) => (
              <button key={name} onClick={() => go([4, 2, 3, 5][i])}>
                <span>
                  <Icon />
                  {i === 2 && !demo ? "Vendo records" : name}
                </span>
                <strong>
                  {demo
                    ? value
                    : i === 2
                      ? (sales.current?.devices.length ?? "—")
                      : i === 0 && sales.current?.totals
                        ? peso(sales.current.totals[0])
                        : live && i === 1
                          ? live.active
                          : live && i === 3
                            ? live.cpu + "%"
                            : "—"}
                </strong>
                <small>
                  {demo
                    ? caption
                    : i === 0
                      ? sales.label
                      : i === 1 || i === 3
                        ? status.state
                        : sales.current
                          ? "Discovered counters"
                          : sales.label}
                </small>
                {demo && (
                  <em
                    style={{
                      background:
                        "conic-gradient(white " + n + "%,#ffffff40 0)",
                    }}
                  >
                    <b>{n}%</b>
                  </em>
                )}
              </button>
            ))}
          </div>
          <div className="body">
            <div>
              {demo ? (
                <Traffic demo />
              ) : (
                <section>
                  <h2>MikroTik monitoring</h2>
                  {live ? (
                    <Monitor status={status} />
                  ) : (
                    <p>Use router setup above to connect a local device.</p>
                  )}
                </section>
              )}
              <div className="pair">
                {[Router, ReceiptText].map((Icon, i) => (
                  <button
                    className="connect"
                    key={i}
                    onClick={() => go(i ? 4 : 5)}
                  >
                    <Icon />
                    <div>
                      {i ? "JuanFi sales" : "MikroTik router"}
                      <small>{i ? sales.label : status.state}</small>
                    </div>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            </div>
            <section>
              <div className="line">
                <h2>System health</h2>
                <Activity />
              </div>
              <p>Live service checks</p>
              {[Server, Database, Cpu].map((Icon, i) => (
                <div className="service" key={i}>
                  <Icon />
                  <div>
                    {["NestJS API", "PostgreSQL", "Background worker"][i]}
                    <small data-status={String(states[i])}>
                      ●　
                      {states[i] === null
                        ? "Unknown"
                        : states[i]
                          ? "Online"
                          : "Unavailable"}
                    </small>
                  </div>
                </div>
              ))}
              <small>Last checked {time || "—"}</small>
              <button className="refresh" disabled={busy} onClick={check}>
                <RefreshCw />
                {busy ? "Checking…" : "Refresh status"}
              </button>
            </section>
          </div>
        </article>
      </main>
      {panel >= 0 && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => open(-1)}
        >
          <div className="line">
            <h2>
              {panel === 11
                ? account.master
                  ? "Master admin"
                  : "My account"
                : features[panel]?.[1] || "Notifications"}
            </h2>
            <button aria-label="Close" onClick={() => open(-1)}>
              <X />
            </button>
          </div>
          {panel === 10 ? (
            <BranchHistory
              account={account}
              sales={sales}
              identity={status.paired ? status.live?.identity : undefined}
            />
          ) : panel === 2 ? (
            <Members
              status={status}
              key={String(status.paired)}
              sales={sales}
              email={account.email}
              setup={() => go(5)}
            />
          ) : panel === 9 ? (
            <Configuration
              key={String(status.paired)}
              status={status}
              setup={() => go(5)}
            />
          ) : panel === 8 ? (
            <Portal />
          ) : panel === 3 ? (
            <Vendos
              sales={sales}
              scope={JSON.stringify([
                account.email,
                status.router?.snapshot?.identity,
              ])}
              reports={() => go(4)}
            />
          ) : panel === 4 ? (
            <Sales sales={sales} status={status} setup={() => go(5)} />
          ) : monitoring ? (
            <Monitor status={status} />
          ) : (
            <p>
              {panel === 11
                ? account.email
                : features[panel]?.[2] ||
                  (ready
                    ? "All local services are online."
                    : "Check the system health panel for service status.")}
            </p>
          )}
          {panel === 11 && (
            <>
              <button className="refresh" onClick={logout}>
                Sign out
                <LogOut />
              </button>
              {!account.master && (
                <p>
                  Subscription ·{" "}
                  {account.validUntil
                    ? "Valid until " +
                      new Date(account.validUntil).toLocaleString()
                    : "Lifetime"}
                </p>
              )}
              <Team />
              <h3>Recent activity</h3>
              {account.events.map((event, i) => (
                <p className="line" key={i}>
                  {event.action}
                  <small>{new Date(event.createdAt).toLocaleString()}</small>
                </p>
              ))}
            </>
          )}
          {panel === 7 && (
            <>
              {mode}
              <Theme />
            </>
          )}
        </dialog>
      )}
    </>
  );
}

import { api } from "./session";
