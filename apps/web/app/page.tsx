"use client";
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
} from "lucide-react";

type Signal = boolean | null;
export default function Overview() {
  const [states, setStates] = useState<Signal[]>([null, null, null]);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/v1/health", {
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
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
  const ready = states.every(Boolean);
  return (
    <>
      <header>
        <nav>
          <Wifi size={30} />
          TikControl<small>Local workspace</small>
        </nav>
      </header>
      <main>
        <div className="heading">
          <h1>System overview</h1>
          <button disabled={busy} onClick={check}>
            <RefreshCw size={16} />
            {busy ? "Checking…" : "Check now"}
          </button>
        </div>
        <section aria-live="polite">
          <div>
            <strong>
              <Activity size={17} /> SYSTEM HEALTH
            </strong>
            <h2>
              {!time
                ? "Checking services…"
                : ready
                  ? "All local services online"
                  : "Service check required"}
            </h2>
            <p>
              {time
                ? "Last checked " + time + " · Updates every 15 seconds"
                : "Waiting for the first response"}
            </p>
          </div>
          <svg viewBox="0 0 300 150" aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <path
                key={i}
                d={
                  "M0 " +
                  (105 + i * 3) +
                  " C90 " +
                  (105 - i * 7) +
                  " 130 " +
                  (5 + i * 13) +
                  " 310 " +
                  (12 + i * 4)
                }
                stroke="currentColor"
                fill="none"
              />
            ))}
          </svg>
        </section>
        <article>
          {[Server, Database, Cpu].map((Icon, i) => (
            <div className="card" key={i}>
              <Icon />
              <b>{["NestJS API", "PostgreSQL", "Background worker"][i]}</b>
              <span data-state={String(states[i])}>
                {states[i] === null
                  ? "Unknown"
                  : states[i]
                    ? "Online"
                    : "Unavailable"}
              </span>
            </div>
          ))}
        </article>
        <h3>Connections</h3>
        <aside>
          {[Router, ReceiptText].map((Icon, i) => (
            <div key={i}>
              <Icon />
              <b>{i ? "JuanFi sales" : "MikroTik router"}</b>
              <small>Not connected</small>
            </div>
          ))}
        </aside>
      </main>
    </>
  );
}
