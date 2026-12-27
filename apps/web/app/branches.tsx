import { Checkout } from "./checkout";
import { useRef, useEffect, useState } from "react";
import { api } from "./session";
import { peso, type useSales } from "./sales";
import type { Account } from "./page";
type Branch = { id: string; name: string };
type Day = {
  day: string;
  branchId: string;
  source: string;
  count: number;
  cents: string;
};
type Report = {
  coins: {
    branchId: string;
    reference: string;
    observedAt: string;
    cents: string;
  }[];
  devices: { name: string; branchId: string; last: string }[];
  expenses: EntryWithBranch[];
  branches: Branch[];
  days: Day[];
};
type EntryWithBranch = Day & { reference: string };
type Entry = {
  day: string;
  source: string;
  reference: string;
  cents: number;
  observedAt: number;
};
function date(offset = 0) {
  return new Date(Date.now() + 8 * 3600000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
function sum(days: Day[], source: string) {
  return days
    .filter((d) => d.source === source)
    .reduce((v, d) => v + BigInt(d.cents), BigInt(0));
}
export function BranchHistory({
  account,
  identity,
  sales,
}: {
  account: Account;
  identity?: string;
  sales: ReturnType<typeof useSales>;
}) {
  const [device, choose] = useState("");
  const [from, start] = useState(date(-29)),
    [to, end] = useState(date()),
    [branch, pick] = useState(""),
    [name, type] = useState(""),
    [info, tell] = useState(""),
    [problem, warn] = useState(""),
    [busy, wait] = useState(false),
    [report, set] = useState<Report>(),
    [rev, refresh] = useState(0);
  useEffect(() => {
    let stop = false;
    set(undefined);
    warn("");
    if (
      !from ||
      !to ||
      from > to ||
      Date.parse(to) - Date.parse(from) > 365 * 86400000
    ) {
      warn("Choose up to 366 days.");
      return;
    }
    api("branches?from=" + from + "&to=" + to)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!stop) set(result);
      })
      .catch(() => {
        if (!stop) warn("Could not load sales. Refresh to retry.");
      });
    return () => {
      stop = true;
    };
  }, [from, to, rev]);
  const selected = report?.branches.find((b) => b.id === branch);
  const days = (report?.days || []).filter(
    (d) => !branch || d.branchId === branch,
  );
  const groups = [...new Set(days.map((d) => d.day))].map((day) => ({
    day,
    rows: days.filter((d) => d.day === day),
  }));
  const totals = groups
    .filter((g) => g.rows.some((r) => r.source === "juanfi"))
    .map((g) => ({ day: g.day, value: sum(g.rows, "juanfi") }));
  const peak = totals.reduce(
    (peak, d) => (d.value > peak ? d.value : peak),
    BigInt(0),
  );
  const costs = sum(days, "expense"),
    net = sum(days, "juanfi") - costs;
  const [auto, arm] = useState("");
  const binding = JSON.stringify([branch, identity, device]);
  const last = useRef(0);
  const pending = "tc-pending-" + JSON.stringify([account.email, binding]);
  const [retry, queue] = useState(false);
  useEffect(() => {
    arm("");
    last.current = 0;
    queue(!!localStorage.getItem(pending));
  }, [pending]);
  useEffect(() => {
    const current = sales.current;
    if (
      auto !== binding ||
      busy ||
      retry ||
      !selected ||
      !current?.totals ||
      last.current === current.readAt
    )
      return;
    last.current = current.readAt;
    void sync("juanfi", true);
  }, [sales.current, auto, binding, busy, retry, selected]);
  async function save(body: object, queued = false) {
    wait(true);
    tell("");
    try {
      const r = await api("branches", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tikcontrol": "1" },
        body: JSON.stringify(body),
      });
      if (!r.ok)
        throw Error(
          r.status === 409
            ? "Duplicate branch, conflicting receipt or counter reset. Check the selected branch and source."
            : "Unable to save. Check input and account access.",
        );
      const out = await r.json();
      if (queued) {
        localStorage.removeItem(pending);
        queue(false);
      }
      if (out.id) {
        pick(out.id);
        type("");
        tell("Branch created.");
      } else tell(out.changed + " records saved. Existing matches skipped.");
      refresh((v) => v + 1);
      return true;
    } catch (e) {
      tell((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  async function sync(source: string, automatic = false) {
    if (!identity || !selected) return;
    const key = JSON.stringify(["tc9", account.email, identity, true]);
    const rows: Entry[] = [];
    try {
      if (source === "juanfi") {
        const current = sales.current;
        if (!current?.totals || Date.now() - current.readAt > 100000)
          throw Error("A complete, fresh sales reading is required.");
        for (const v of current.devices)
          if (!v.unavailable && (!device || v.device === device))
            rows.push({
              source,
              reference: identity + "/" + v.device,
              cents: v.amounts[0],
              day: v.date,
              observedAt: current.readAt,
            });
      } else {
        const paid: Record<string, { date: string; cents: number }> =
          JSON.parse(localStorage.getItem(key + "paid") || "{}");
        const cash: Record<string, number> = JSON.parse(
          localStorage.getItem(key + "cash") || "{}",
        );
        for (const [reference, v] of Object.entries(paid))
          if (v.date >= from && v.date <= to)
            rows.push({
              source: "voucher",
              reference,
              cents: v.cents,
              day: v.date,
              observedAt: Date.now(),
            });
        for (const [day, cents] of Object.entries(cash))
          if (day >= from && day <= to)
            rows.push({
              source: "cash",
              reference: identity,
              cents,
              day,
              observedAt: Date.now(),
            });
      }
      if (!rows.length) throw Error("No local records in this date range.");
      if (rows.length > 200)
        throw Error(
          "Select a shorter range. Up to 200 records can be saved at once.",
        );
      if (automatic) {
        if (localStorage.getItem(pending)) {
          queue(true);
          return;
        }
        const batch = { action: "record", branchId: branch, rows };
        localStorage.setItem(pending, JSON.stringify(batch));
        queue(true);
        await save(batch, true);
        return;
      }
      if (
        confirm(
          "Save " +
            rows.length +
            " records from " +
            identity +
            " to " +
            selected.name +
            " in PostgreSQL? Includes dates, amounts and device or receipt references. No voucher codes.",
        )
      )
        await save({ action: "record", branchId: branch, rows });
    } catch (e) {
      tell((e as Error).message);
    }
  }
  return (
    <div className="inventory sales config history">
      <form
        className="line"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ action: "create", name });
        }}
      >
        <input
          aria-label="New branch"
          placeholder="New branch name"
          value={name}
          required
          maxLength={60}
          onChange={(e) => type(e.target.value)}
        />
        <button className="refresh" disabled={busy}>
          Add branch
        </button>
      </form>
      <select
        aria-label="Report branch"
        value={branch}
        onChange={(e) => {
          pick(e.target.value);
          tell("");
        }}
      >
        <option value="">All branches</option>
        {report?.branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <div className="params">
        <label>
          From
          <input
            type="date"
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          Through
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
      </div>
      {selected && <p>Branch ID · {selected.id}</p>}
      {selected && <Checkout key={selected.id} branchId={selected.id} />}
      {problem && <p role="alert">{problem}</p>}
      {report && (
        <>
          <section>
            <h3>Expenses · {peso(costs.toString())}</h3>
            <p>
              Net from recorded counters ·{" "}
              {!totals.length
                ? "Awaiting sales"
                : (net < 0 ? "−" : "") +
                  peso((net < 0 ? -net : net).toString())}
            </p>
            <button
              className="refresh"
              disabled={!days.length}
              onClick={() => {
                const csv = [
                  "Day,Branch,Source,Records,PHP",
                  ...days.map((d) =>
                    [
                      d.day,
                      report.branches.find((b) => b.id === d.branchId)?.name,
                      d.source,
                      d.count,
                      (BigInt(d.cents) / BigInt(100)).toString() +
                        "." +
                        d.cents.padStart(2, "0").slice(-2),
                    ].join(","),
                  ),
                ].join("\r\n");
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([csv], { type: "text/csv" }),
                );
                a.download = "branches-" + from + "-" + to + ".csv";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              Export CSV for Excel
            </button>
            <button className="refresh" onClick={() => window.print()}>
              Print / PDF
            </button>
            <details>
              <summary>Vendo inventory · latest saved readings</summary>
              {report.devices
                .filter((d) => !branch || d.branchId === branch)
                .map((d) => (
                  <p key={d.branchId + d.name}>
                    {d.name} · {new Date(d.last).toLocaleString()}
                  </p>
                ))}
            </details>
            <details>
              <summary>Expense ledger</summary>
              {report.expenses
                .filter((d) => !branch || d.branchId === branch)
                .map((d) => (
                  <p key={d.day + d.branchId + d.reference}>
                    {d.day} · {d.reference} · {peso(d.cents)}
                  </p>
                ))}
            </details>
            {selected && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form),
                    reference = String(f.get("reference")).trim(),
                    day = String(f.get("date")),
                    cents = Math.round(Number(f.get("amount")) * 100);
                  if (
                    !reference ||
                    !confirm(
                      "Record " +
                        peso(cents) +
                        " expense for " +
                        selected.name +
                        " on " +
                        day +
                        "? Entries are permanent.",
                    )
                  )
                    return;
                  if (
                    await save({
                      action: "record",
                      branchId: branch,
                      rows: [
                        {
                          source: "expense",
                          day,
                          cents,
                          reference,
                          observedAt: Date.now(),
                        },
                      ],
                    })
                  )
                    form.reset();
                }}
              >
                <label>
                  Expense date
                  <input
                    name="date"
                    type="date"
                    min={from}
                    max={to}
                    defaultValue={to}
                    required
                  />
                </label>
                <label>
                  Unique receipt and description
                  <input name="reference" maxLength={160} required />
                </label>
                <label>
                  Amount in PHP
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                  />
                </label>
                <button disabled={busy} className="refresh">
                  Record expense
                </button>
              </form>
            )}
            <details>
              <summary>
                Coin transactions ·{" "}
                {days.some((r) => r.source === "coin")
                  ? peso(sum(days, "coin").toString())
                  : "No transaction feed records"}
              </summary>
              <p>
                Latest 200 across branches. Already included in counters where
                available. Compare totals separately.
              </p>
              {report.coins
                .filter((c) => !branch || c.branchId === branch)
                .map((c) => (
                  <p key={c.reference}>
                    {new Date(c.observedAt).toLocaleString("en-PH", {
                      timeZone: "Asia/Manila",
                    })}{" "}
                    · {c.reference} · {peso(c.cents)}
                  </p>
                ))}
            </details>
            <small>JuanFi counters · {groups.length} days with records</small>
            <h2>{peso(sum(days, "juanfi").toString())}</h2>
            <p>
              Voucher receipts {peso(sum(days, "voucher").toString())} · Cash
              counts {peso(sum(days, "cash").toString())}
            </p>
          </section>
          <p>
            Amounts are shown separately. Cash and vouchers may already be
            included in the counters.
          </p>
        </>
      )}
      <button className="refresh" onClick={() => refresh((v) => v + 1)}>
        Refresh history
      </button>
      {info && <p role="status">{info}</p>}
      {!selected ? (
        <p>Choose one branch to save sales.</p>
      ) : !identity ? (
        <p>Pair a router to import readings and local receipts.</p>
      ) : (
        <>
          <p>
            {identity} → {selected.name} · Choose a single vendo if this router
            serves multiple branches. Local cash and receipts cover the entire
            router.
          </p>
          {!sales.current?.totals ? (
            <>
              <button
                className="refresh"
                disabled={sales.busy}
                onClick={() =>
                  sales.enabled ? sales.refresh() : sales.enable(true)
                }
              >
                Read JuanFi counters
              </button>
              <p>{sales.error || sales.label}</p>
            </>
          ) : (
            <>
              <select
                aria-label="Vendo for import"
                value={device}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All vendos on this router</option>
                {sales.current.devices.map((v) => (
                  <option key={v.device}>{v.device}</option>
                ))}
              </select>
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={auto === binding}
                  onChange={(e) => arm(e.target.checked ? binding : "")}
                />{" "}
                Auto-save new counters to {selected.name} while this view is
                open. Pending amounts and device labels stay in this browser
                until saved.
              </label>
              {retry && (
                <button
                  className="refresh"
                  disabled={busy}
                  onClick={() => {
                    const value = localStorage.getItem(pending);
                    if (value) void save(JSON.parse(value), true);
                    else queue(false);
                  }}
                >
                  Retry pending upload
                </button>
              )}
              <button
                className="refresh"
                disabled={busy || retry}
                onClick={() => sync("juanfi")}
              >
                Save counters · {sales.current.today}
              </button>
            </>
          )}
          <button
            className="refresh"
            disabled={busy}
            onClick={() => sync("local")}
          >
            Import receipts and cash for range
          </button>
        </>
      )}
      {report && (
        <>
          <h3>Daily history</h3>
          {totals.length > 1 && (
            <>
              <p>
                JuanFi · peak {peso(peak.toString())} · average per recorded day{" "}
                {peso((sum(days, "juanfi") / BigInt(totals.length)).toString())}
              </p>
              <div
                className="dailyBars"
                aria-label="Daily counter totals in chronological order"
              >
                {[...totals].reverse().map((d) => (
                  <span
                    key={d.day}
                    title={d.day + " · " + peso(d.value.toString())}
                    style={{
                      height:
                        Math.max(
                          2,
                          (Number(d.value) * 100) / Number(peak || 1),
                        ) + "%",
                    }}
                  />
                ))}
              </div>
            </>
          )}

          {!days.length && <p>No records in this period.</p>}
          {groups.map(({ day, rows }) => (
            <details className="counter" key={day}>
              <summary>
                {day} · JuanFi{" "}
                {rows.some((r) => r.source === "juanfi")
                  ? peso(sum(rows, "juanfi").toString())
                  : "—"}
              </summary>
              {rows.map((d) => (
                <p key={d.branchId + d.source}>
                  {report.branches.find((b) => b.id === d.branchId)?.name} ·{" "}
                  {d.source} ({d.count}) · {peso(d.cents)}
                </p>
              ))}
            </details>
          ))}
        </>
      )}
    </div>
  );
}
