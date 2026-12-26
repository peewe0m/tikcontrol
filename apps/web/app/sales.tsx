import { useEffect, useState } from "react";
import type { useRouterStatus } from "./monitor";
type Status = ReturnType<typeof useRouterStatus>;
type Row =
  | { device: string; unavailable: true }
  | {
      device: string;
      unavailable?: false;
      date: string;
      first: string;
      amounts: number[];
      unallocated: number[];
      lifetime: number;
      sinceSetup: number;
    };
type Report = {
  today: string;
  devices: Row[];
  totals: string[] | null;
  readAt: number;
};
const periods = ["Daily", "Weekly", "Monthly", "Yearly"];
export function peso(cents: number | string) {
  const digits = String(cents).padStart(3, "0");
  return (
    "₱" +
    digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    "." +
    digits.slice(-2)
  );
}
export function useSales({ paired, readSales }: Status) {
  const [enabled, enable] = useState(false);
  const [report, set] = useState<Report>();
  const [error, warn] = useState("");
  const [revision, refresh] = useState(0);
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (!paired || !enabled) {
      set(undefined);
      warn("");
      enable(false);
      wait(false);
      return;
    }
    let stopped = false;
    async function load() {
      wait(true);
      try {
        const next = await readSales();
        if (!stopped) {
          set(next);
          warn("");
        }
      } catch (e) {
        if (!stopped)
          warn(
            e instanceof Error && e.message === "404"
              ? "This connector needs the sales update. Download the new file, stop the old connector with Ctrl+C and pair again."
              : "Sales counters unavailable. Check the connector and read-only permissions. No sales have been assumed.",
          );
      } finally {
        if (!stopped) wait(false);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [enabled, paired, readSales, revision]);
  const current =
    paired && enabled && !error && report && Date.now() - report.readAt < 100000
      ? report
      : undefined;
  return {
    enabled,
    enable,
    report,
    error,
    busy,
    current,
    refresh: () => refresh((n) => n + 1),
    label: !paired
      ? "Pair connector"
      : !enabled
        ? "Set up sales"
        : error
          ? "Check source"
          : current?.totals
            ? "Router counters"
            : busy
              ? "Reading…"
              : "Check coverage",
  };
}
export function Sales({
  sales,
  status,
  setup,
}: {
  sales: ReturnType<typeof useSales>;
  status: Status;
  setup: () => void;
}) {
  const [period, select] = useState(0);
  const { report, current, error, enabled, enable, busy } = sales;
  return (
    <div className="sales">
      <p>
        Read-only · Per-vendo totals from the router’s JuanFi V1 collector.
        These figures stay in this tab and are separate from license payments.
      </p>
      {!status.paired ? (
        <button className="refresh" onClick={setup}>
          Open router setup
        </button>
      ) : !enabled ? (
        <>
          <p>
            Read the router clock, script names and matching sales state records
            every minute. No scripts are run. Compare the totals with JuanFi
            before using them for accounting.
          </p>
          <button className="refresh" onClick={() => enable(true)}>
            Read sales counters
          </button>
        </>
      ) : (
        <>
          {error && <p role="alert">{error}</p>}
          {busy && <p role="status">Checking router counters…</p>}
          {report && (
            <>
              <div className="line">
                <b>{report.today}</b>
                <select
                  aria-label="Reporting period"
                  value={period}
                  onChange={(e) => select(+e.target.value)}
                >
                  {periods.map((label, i) => (
                    <option key={label} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <section>
                <small>{periods[period]} · Router date</small>
                <h1>
                  {current?.totals
                    ? peso(current.totals[period])
                    : "Unavailable"}
                </h1>
                <small>
                  Last read {new Date(report.readAt).toLocaleTimeString()} ·{" "}
                  {report.devices.length} devices
                </small>
              </section>
              {!current && (
                <p>Last known values only. Refresh to check the source.</p>
              )}
              {!report.devices.length ? (
                <p>No supported V1 records found.</p>
              ) : (
                !report.totals && (
                  <p>
                    Total withheld because at least one device has an outdated
                    or unreadable record.
                  </p>
                )
              )}
              {report.devices.map((row) => (
                <div className="counter" key={row.device}>
                  <b>{row.device}</b>
                  {row.unavailable ? (
                    <p>
                      Unavailable · Check the V1 record and read permissions.
                    </p>
                  ) : (
                    <>
                      <div className="line">
                        <small>
                          {row.date === report.today ? "Reported" : "Stale"} ·{" "}
                          {row.date}
                        </small>
                        <b>{peso(row.amounts[period])}</b>
                      </div>
                      <small>
                        Unallocated at period changes ·{" "}
                        {peso(row.unallocated[period])}
                      </small>
                      <details>
                        <summary>Counter history</summary>
                        <p>
                          Tracked since {row.first}
                          <br />
                          Since setup {peso(row.sinceSetup)}
                          <br />
                          Lifetime {peso(row.lifetime)}
                        </p>
                      </details>
                    </>
                  )}
                </div>
              ))}
              <p>
                Unallocated amounts are cumulative and excluded. The collector
                records dates only. Same-day updates and individual transactions
                are unverified.
              </p>
            </>
          )}
          <button className="refresh" disabled={busy} onClick={sales.refresh}>
            Refresh counters
          </button>
          <button className="alternate" onClick={() => enable(false)}>
            Stop reading sales
          </button>
        </>
      )}
      {(!enabled || error) && (
        <button className="refresh" onClick={status.download}>
          Download updated connector
        </button>
      )}
    </div>
  );
}
