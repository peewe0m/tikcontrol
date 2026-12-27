import { useState, useEffect } from "react";
import type { useRouterStatus } from "./monitor";
import { peso, type useSales } from "./sales";
import {
  payment,
  validatePromo,
  type Registry,
  type Member,
  type Promo,
} from "./voucher-model";

const demo: Registry = {
  identity: "Training",
  version: "7.22.1",
  today: "2026-12-27",
  profiles: ["default", "Guest"],
  members: [
    {
      id: "*1",
      label: "User sample",
      profile: "Guest",
      disabled: false,
      expired: true,
      active: 0,
      uptime: "1h",
      limit: "1h",
      bytes: 1024,
      cap: 0,
      stamp: "",
      voucher: { batch: "preview-only", index: 1, cents: 500 },
    },
  ],
  sessions: [{ label: "Guest session", uptime: "3m", bytes: 500000 }],
};
const size = (n: number) =>
  Number.isFinite(n) ? (n / 1048576).toFixed(2) + " MiB" : "Unknown";
function download(data: object, filename = "TikControl-users.json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
type Props = {
  status: ReturnType<typeof useRouterStatus>;
  sales: ReturnType<typeof useSales>;
  email: string;
  setup: () => void;
};
export function Members({ status, sales, email, setup }: Props) {
  const [reading, enable] = useState(false),
    [data, set] = useState<Registry>(),
    [error, warn] = useState(""),
    [rev, refresh] = useState(0);
  const [seen, time] = useState(0);
  useEffect(() => {
    if (!reading || !status.paired) return;
    let stopped = false;
    async function load() {
      try {
        const result = await status.readMembers();
        if (!stopped) {
          set(result);
          time(Date.now());
          warn("");
        }
      } catch (e) {
        if (!stopped) {
          set(undefined);
          warn(
            e instanceof Error && e.message === "404"
              ? "Download the Phase 9 connector, restart it and pair again."
              : "Reading unavailable. Check router permissions and pairing.",
          );
        }
      }
    }
    void load();
    const timer = setInterval(load, 30000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [status.paired, status.readMembers, reading, rev]);
  return (
    <div className="sales inventory config members">
      {!reading && (
        <>
          <p>
            Preview packages with sample data or read users and sessions
            locally. Names are masked. No passwords are requested from RouterOS.
          </p>
          <button
            className="refresh"
            onClick={status.paired ? () => enable(true) : setup}
          >
            {status.paired ? "Read hotspot users" : "Pair connector"}
          </button>
        </>
      )}
      {reading && (
        <button className="refresh" onClick={() => refresh(rev + 1)}>
          Refresh users
        </button>
      )}
      <button className="refresh" onClick={status.download}>
        Download connector
      </button>
      {error && <p role="alert">{error}</p>}
      {reading && !data && !error && <p>Reading hotspot users…</p>}
      {(!reading || data) && (
        <Workspace
          key={reading ? data?.identity : "sample"}
          live={reading}
          seen={seen}
          data={data || demo}
          sales={sales}
          email={email}
        />
      )}
    </div>
  );
}
function Workspace({
  data,
  live,
  seen,
  sales,
  email,
}: {
  data: Registry;
  live: boolean;
  seen: number;
  sales: Props["sales"];
  email: string;
}) {
  const [tab, open] = useState("Users"),
    [q, search] = useState(""),
    [filter, select] = useState("All");
  const [message, tell] = useState("");
  const [form, edit] = useState({
    title: "One hour",
    profile: data.profiles[0] || "",
    minutes: "60",
    mib: "0",
    price: "5",
    count: "10",
  });
  const [preview, review] = useState<Promo>();
  const key = JSON.stringify(["tc9", email, data.identity, live]);
  function stored<T>(suffix: string, fallback: T): T {
    try {
      return (
        JSON.parse(localStorage.getItem(key + suffix) || "null") ?? fallback
      );
    } catch {
      return fallback;
    }
  }
  const [packages, save] = useState<Promo[]>(() => stored("promos", []));
  const [paid, record] = useState<
    Record<string, { date: string; cents: number }>
  >(() => stored("paid", {}));
  const [cash, count] = useState<Record<string, number>>(() =>
    stored("cash", {}),
  );
  const [amount, type] = useState("");
  function persist(suffix: string, value: unknown) {
    try {
      localStorage.setItem(key + suffix, JSON.stringify(value));
      return true;
    } catch {
      tell("Could not save. Check browser storage.");
      return false;
    }
  }
  const spent = data.members.filter(
    (u) => u.voucher && u.expired && !u.disabled && !u.active,
  );
  function plan(action: string, targets: Member[] = [], promo?: Promo) {
    if (!live || Date.now() - seen > 60000)
      return tell("Refresh live users before saving a plan.");
    download({
      revision: 1,
      batch: crypto.randomUUID(),
      kind: "members",
      identity: data.identity,
      version: data.version,
      at: seen,
      action,
      targets: targets.map(({ id, stamp }) => ({ id, stamp })),
      promo,
    });
    tell(
      "Plan saved. Use the local operator within ten minutes. No changes have been made.",
    );
  }
  const items = data.members.filter(
    (u) =>
      (filter === "All" ||
        (filter === "Expired" && u.expired) ||
        (filter === "Disabled" && u.disabled) ||
        (filter === "Active" && u.active) ||
        (filter === "Vouchers" && u.voucher)) &&
      [u.label, u.id, u.profile, u.voucher?.batch]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const [limit, more] = useState(40);
  const current = sales.current;
  const day = data.today;
  const receipts = Object.values(paid).filter((v) => v.date === day);
  const total = receipts.reduce((a, b) => a + b.cents, 0);
  const reported =
    live &&
    current?.today === day &&
    current.totals &&
    Number.isSafeInteger(Number(current.totals[0]))
      ? Number(current.totals[0])
      : undefined;
  return (
    <>
      <section>
        <small>
          {live
            ? data.identity +
              " · " +
              new Date(seen).toLocaleTimeString() +
              " · Every 30s"
            : "Sample data · Preview only"}
        </small>
        <h2>
          {data.members.length} users · {data.sessions.length} sessions
        </h2>
        {spent.length} spent vouchers eligible for retirement
      </section>
      <nav>
        {["Users", "Sessions", "Vouchers", "Reconcile"].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              open(t);
              tell("");
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      {message && <p role="status">{message}</p>}
      {tab === "Users" && (
        <>
          <input
            type="search"
            aria-label="Find hotspot user"
            placeholder="Search profile, user ID or batch"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="User status"
            value={filter}
            onChange={(e) => select(e.target.value)}
          >
            {["All", "Vouchers", "Active", "Expired", "Disabled"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {live && spent.length > 0 && (
            <button
              className="refresh"
              onClick={() => plan("retire", spent.slice(0, 100))}
            >
              Plan to disable {Math.min(100, spent.length)} spent vouchers
            </button>
          )}
          <p>
            {items.length} matching users. Expired means a recorded quota is
            exhausted. Active sessions must end before changes.
          </p>
          {items.slice(0, limit).map((u) => {
            const v = u.voucher,
              ref = v && v.batch + "/" + v.index;
            return (
              <details className="counter" key={u.id}>
                <summary>
                  {v ? v.batch.slice(0, 8) + " / " + v.index : u.label} ·{" "}
                  {u.profile} ·{" "}
                  {u.disabled
                    ? "Disabled"
                    : u.expired
                      ? "Expired"
                      : u.active
                        ? "Active"
                        : u.expired === null
                          ? "Unknown usage"
                          : "Available"}
                </summary>
                <p>
                  {u.label} · {u.id} · {u.active} sessions
                </p>
                <p>
                  Time {u.uptime || "unknown"} /{" "}
                  {u.limit === "0s" ? "unlimited" : u.limit} · Data{" "}
                  {size(u.bytes)} / {u.cap ? size(u.cap) : "unlimited"}
                </p>
                {live && !u.active && (!u.disabled || u.expired === false) && (
                  <button
                    className="refresh"
                    onClick={() => plan(u.disabled ? "enable" : "disable", [u])}
                  >
                    Plan {u.disabled ? "enable" : "disable"}
                  </button>
                )}
                {live &&
                  v &&
                  ref &&
                  (paid[ref] ? (
                    <p>
                      Payment recorded · {paid[ref].date} ·{" "}
                      {peso(paid[ref].cents)}
                    </p>
                  ) : (
                    <button
                      className="refresh"
                      onClick={() => {
                        if (
                          !confirm(
                            "Confirm receipt of " +
                              peso(v.cents) +
                              " for " +
                              ref +
                              " on " +
                              day +
                              "?",
                          )
                        )
                          return;
                        const next = {
                          ...stored("paid", paid),
                          [ref]: { date: day, cents: v.cents },
                        };
                        if (persist("paid", next)) record(next);
                      }}
                    >
                      Record payment {peso(v.cents)}
                    </button>
                  ))}
              </details>
            );
          })}
          {items.length > limit && (
            <button className="refresh" onClick={() => more(limit + 40)}>
              Show more
            </button>
          )}
        </>
      )}
      {tab === "Sessions" && (
        <>
          {!data.sessions.length && <p>No active sessions.</p>}
          {data.sessions.map((s, i) => (
            <div className="counter" key={i}>
              {s.label} · {s.uptime} · {size(s.bytes)}
            </div>
          ))}
        </>
      )}
      {tab === "Vouchers" && (
        <>
          <p>
            Code-only login · Blank password. Confirm the selected profile works
            with your JuanFi portal. Zero means unlimited for one allowance.
          </p>
          {packages.length > 0 && (
            <select
              aria-label="Saved packages"
              value=""
              onChange={(e) => {
                const p = packages[Number(e.target.value)];
                if (p) {
                  edit({
                    title: p.title,
                    profile: p.profile,
                    minutes: String(p.minutes),
                    mib: String(p.mib),
                    price: String(p.cents / 100),
                    count: String(p.count),
                  });
                  review(undefined);
                }
              }}
            >
              <option disabled value="">
                Load saved package
              </option>
              {packages.map((p, i) => (
                <option key={p.title} value={i}>
                  {p.title} · {peso(p.cents)}
                </option>
              ))}
            </select>
          )}
          <div className="params">
            {(Object.keys(form) as (keyof typeof form)[]).map((k) => (
              <label key={k}>
                {
                  {
                    title: "Package name",
                    profile: "Hotspot profile",
                    price: "Price (PHP)",
                    count: "Quantity (1–100)",
                    minutes: "Time (minutes)",
                    mib: "Data (MiB)",
                  }[k]
                }
                {k === "profile" ? (
                  <select
                    value={form.profile}
                    onChange={(e) => {
                      edit({ ...form, profile: e.target.value });
                      review(undefined);
                    }}
                  >
                    {data.profiles.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={form[k]}
                    onChange={(e) => {
                      edit({ ...form, [k]: e.target.value });
                      review(undefined);
                    }}
                  />
                )}
              </label>
            ))}
          </div>
          <button
            className="refresh"
            onClick={() => {
              try {
                const integer = (s: string) =>
                  /^\d+$/.test(s) ? Number(s) : NaN;
                review(
                  validatePromo(
                    {
                      title: form.title,
                      profile: form.profile,
                      minutes: integer(form.minutes),
                      mib: integer(form.mib),
                      count: integer(form.count),
                      cents: payment(form.price),
                    },
                    data.profiles,
                  ),
                );
                tell("");
              } catch (e) {
                tell((e as Error).message);
              }
            }}
          >
            Preview batch
          </button>
          {preview && (
            <div className="ticket">
              <b>
                {preview.title} · {peso(preview.cents)}
              </b>
              <p>
                {preview.minutes || "Unlimited"} min ·{" "}
                {preview.mib || "Unlimited"} MiB
              </p>
              <strong>
                {preview.count} vouchers · {peso(preview.count * preview.cents)}{" "}
                face value
              </strong>
              <p>
                After approval the operator creates a private printable HTML
                sheet. Open it locally and press Ctrl+P.
              </p>
              <button
                className="refresh"
                onClick={() => {
                  const next = [
                    preview,
                    ...packages.filter((p) => p.title !== preview.title),
                  ];
                  if (persist("promos", next)) {
                    save(next);
                    tell("Package saved in this browser.");
                  }
                }}
              >
                Save package
              </button>
              {live && (
                <button
                  className="refresh"
                  onClick={() => plan("issue", [], preview)}
                >
                  Save issuance plan
                </button>
              )}
            </div>
          )}
        </>
      )}
      {tab === "Reconcile" && (
        <>
          <h3>{day} · Router date</h3>
          <p>
            Confirmed voucher receipts · {receipts.length} · {peso(total)}
          </p>
          <p>
            Compare counted JuanFi cash with the daily counter. Keep voucher
            receipts separate unless your counter includes them. Data stays in
            this browser.
          </p>
          {!live ? (
            <p>Read hotspot users to reconcile live totals.</p>
          ) : reported === undefined ? (
            <>
              <p>
                {sales.error ||
                  "A complete same-day sales reading is required."}
              </p>
              <button
                className="refresh"
                onClick={() =>
                  sales.enabled ? sales.refresh() : sales.enable(true)
                }
              >
                Read sales counters
              </button>
            </>
          ) : (
            <>
              <p>JuanFi reported · {peso(reported)}</p>
              {cash[day] !== undefined && (
                <button
                  className="refresh"
                  onClick={() =>
                    download(
                      {
                        router: data.identity,
                        date: day,
                        readAt: current?.readAt,
                        currency: "PHP",
                        unit: "centavos",
                        juanfi: reported,
                        counted: cash[day],
                        difference: cash[day] - reported,
                        voucherReceiptsSeparate: total,
                        voucherCount: receipts.length,
                      },
                      "TikControl-reconciliation-" + day + ".json",
                    )
                  }
                >
                  Export daily comparison
                </button>
              )}
              <label>
                Counted cash (PHP)
                <input value={amount} onChange={(e) => type(e.target.value)} />
              </label>
              <button
                className="refresh"
                onClick={() => {
                  try {
                    const next = { ...cash, [day]: payment(amount) };
                    if (persist("cash", next)) {
                      count(next);
                      tell("Count saved.");
                    }
                  } catch (e) {
                    tell((e as Error).message);
                  }
                }}
              >
                Save cash count
              </button>
              {cash[day] !== undefined && (
                <p>
                  Counted {peso(cash[day])} ·{" "}
                  {cash[day] === reported
                    ? "Balanced"
                    : (cash[day] < reported ? "Short " : "Over ") +
                      peso(Math.abs(cash[day] - reported))}
                </p>
              )}
            </>
          )}
        </>
      )}
      {live && (
        <p>
          <a href="/tikcontrol-operator.txt" download="TikControl-Operator.cjs">
            Download local operator
          </a>{" "}
          · Lab use only. Review the plan and backup in PowerShell.
        </p>
      )}
    </>
  );
}
