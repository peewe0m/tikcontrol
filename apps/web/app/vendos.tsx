import { useState } from "react";
import { peso, type useSales } from "./sales";

type Labels = { alias: string; location: string };
function loadLabels(key: string): Labels {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null");
    if (typeof data?.alias === "string" && typeof data.location === "string")
      return data;
  } catch {}
  return { alias: "", location: "" };
}

export function Vendos({
  sales,
  scope,
  reports,
}: {
  sales: ReturnType<typeof useSales>;
  scope: string;
  reports: () => void;
}) {
  const [query, search] = useState("");
  const [filter, choose] = useState("All");
  const [message, notify] = useState("");
  const report = sales.current;
  if (!report)
    return (
      <div className="sales">
        <p>
          {sales.error ||
            (sales.busy
              ? "Reading counters…"
              : "Open Sales reports and enable counter readings to discover vending machines.")}
        </p>
        <button className="refresh" onClick={reports}>
          Open sales reports
        </button>
      </div>
    );
  const rows = report.devices.map((row) => {
    const key = "tikcontrol.vendo." + scope + "." + row.device;
    const state = row.unavailable
      ? "Unreadable"
      : row.date === report.today
        ? "Current"
        : "Date mismatch";
    return { row, key, state, ...loadLabels(key) };
  });
  const shown = rows.filter(
    ({ row, state, alias, location }) =>
      (filter === "All" || filter === state) &&
      [row.device, alias, location]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="sales inventory">
      <section>
        <small>Router date · {report.today}</small>
        <h2>{rows.length} vendo records</h2>
        {rows.filter((r) => r.state === "Current").length} current ·{" "}
        {rows.filter((r) => r.state !== "Current").length} need review
      </section>
      <p>
        Counter dates show when sales were recorded. Machine connectivity is
        unknown. Names and locations stay in this browser.
      </p>
      <input
        type="search"
        placeholder="Search ID, name or location"
        aria-label="Search vendos"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <select
        aria-label="Counter status"
        value={filter}
        onChange={(e) => choose(e.target.value)}
      >
        {["All", "Current", "Date mismatch", "Unreadable"].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <div role="status">{message}</div>
      {!shown.length && (
        <p>
          {rows.length
            ? "No matching machines."
            : "No compatible V1 counters found."}
        </p>
      )}
      {shown.map(({ row, key, state, alias, location }) => (
        <details className="counter" key={key}>
          <summary>
            <strong>{alias || row.device}</strong> · {state}
            <small>
              {alias && row.device + " · "}
              {location}
            </small>
          </summary>
          {!row.unavailable && (
            <p>
              Counter date {row.date} · Daily {peso(row.amounts[0])} · Lifetime{" "}
              {peso(row.lifetime)}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              try {
                localStorage.setItem(
                  key,
                  JSON.stringify({
                    alias: String(values.get("alias")).trim(),
                    location: String(values.get("location")).trim(),
                  }),
                );
                notify("Saved " + row.device + " in this browser.");
              } catch {
                notify("Unable to save. Check browser storage settings.");
              }
            }}
            onChange={() => notify("")}
          >
            <label>
              Display name
              <input name="alias" maxLength={64} defaultValue={alias} />
            </label>
            <label>
              Location
              <input name="location" maxLength={100} defaultValue={location} />
            </label>
            <button className="refresh">Save details</button>
          </form>
        </details>
      ))}
      <button className="refresh" onClick={reports}>
        Open sales reports
      </button>
    </div>
  );
}
