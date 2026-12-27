import { Shared } from "./team";
import { useEffect, useState } from "react";
import {
  Layers,
  Wallet,
  Users,
  Activity,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  ArrowRight,
} from "lucide-react";
import { api } from "./session";
type Row = {
  id: string;
  email: string;
  access: string;
  activatedAt: string | null;
  validUntil: string | null;
  termDays: number | null;
  issuedAt: string | null;
  active: boolean;
  signedIn: boolean;
  lastLogin: string | null;
  createdAt: string;
};
type Summary = {
  gcash: boolean;
  monthly: { month: string; method: string; count: number; cents: string }[];
  total: number;
  count: number;
  customers: Row[];
};
const post = (path: string, body: object) =>
  api(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-tikcontrol": "1" },
    body: JSON.stringify(body),
  });
export function Activation({
  logout,
  done,
}: {
  logout: () => void;
  done: () => void;
}) {
  const [error, warn] = useState("");
  return (
    <div className="access">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const key = String(new FormData(e.currentTarget).get("key"))
              .trim()
              .toUpperCase();
            const response = await post("activate", { key });
            if (response.ok) done();
            else
              warn(
                "Check your key. It must be unused and issued to this account.",
              );
          } catch {
            warn("Connection interrupted. Try again.");
          }
        }}
      >
        <div className="brand">
          <Layers />
          TikControl
        </div>
        <h1>Activate full access</h1>
        <p>
          Your account is approved. Enter the key from your master admin to
          unlock your workspace.
        </p>
        <Shared />
        <label>
          License key
          <span>
            <KeyRound />
            <input name="key" required placeholder="TC-…" autoComplete="off" />
          </span>
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="refresh">
          Activate
          <ArrowRight />
        </button>
        <button className="alternate" type="button" onClick={logout}>
          Sign out
        </button>
      </form>
    </div>
  );
}
export function Admin({
  logout,
  workspace,
}: {
  logout: () => void;
  workspace: () => void;
}) {
  const [data, set] = useState<Summary>();
  const [search, query] = useState("");
  const [filter, choose] = useState("All");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [dialog, show] = useState<{ row: Row; action: string; key?: string }>();
  const [message, report] = useState("");
  async function refresh() {
    try {
      const r = await api("commercial");
      if (r.status === 403) {
        location.reload();
        return;
      }
      if (!r.ok) throw Error();
      set(await r.json());
      warn("");
    } catch {
      warn("Unable to refresh customer data. Please retry.");
    }
  }
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, []);
  const rows = data?.customers ?? [];
  const stats = [
    [
      Wallet,
      "Total sales",
      new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
      }).format((data?.total ?? 0) / 100),
      (data?.count ?? 0) + " recorded payments",
    ],
    [
      Users,
      "Signed in",
      rows.filter((r) => r.signedIn).length,
      "Unexpired sessions",
    ],
    [
      Activity,
      "Active now",
      rows.filter((r) => r.active).length,
      "Visible in last 5 min",
    ],
    [
      KeyRound,
      "Full access",
      rows.filter(
        (r) =>
          r.activatedAt &&
          (!r.validUntil || Date.parse(r.validUntil) > Date.now()),
      ).length,
      "Current licenses",
    ],
  ] as const;
  const view = rows.filter(
    (r) =>
      r.email.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "All" || r.access === filter),
  );
  const labels: Record<string, string> = {
    accept: "Accept registration",
    delete: "Delete registration",
    issue: "Generate full-access key",
    revoke: "Revoke full access",
    payment: "Record payment",
    renew: "Record payment and renew",
  };
  function action(row: Row, name: string, label: string) {
    return (
      <button
        className={"mode " + name}
        onClick={() => {
          report("");
          show({ row, action: name });
        }}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="commercial">
      <header>
        <div className="brand">
          <Layers />
          TikControl
        </div>
        <small>Master admin</small>
        <button onClick={workspace}>My workspace</button>
        <button onClick={logout} aria-label="Sign out">
          <LogOut />
        </button>
      </header>
      <article>
        <div className="line">
          <h1>Commercial overview</h1>
          <button
            className="mode"
            aria-label="Refresh overview"
            onClick={refresh}
          >
            <RefreshCw />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="cards">
          {stats.map(([Icon, title, value, hint]) => (
            <button disabled key={title}>
              <span>
                <Icon />
                {title}
              </span>
              <strong>{data ? value : "—"}</strong>
              <small>{hint}</small>
            </button>
          ))}
        </div>
        <section>
          <h2>License revenue · Philippine time</h2>
          <p>
            {
              rows.filter(
                (r) => r.validUntil && Date.parse(r.validUntil) <= Date.now(),
              ).length
            }{" "}
            expired ·{" "}
            {
              rows.filter(
                (r) =>
                  r.validUntil &&
                  Date.parse(r.validUntil) > Date.now() &&
                  Date.parse(r.validUntil) <= Date.now() + 7 * 86400000,
              ).length
            }{" "}
            expiring within seven days
          </p>
          {!data?.monthly?.length && <p>No payments recorded.</p>}
          {data?.monthly?.map((m) => (
            <div className="line" key={m.month + m.method}>
              <p>
                {m.month} ·{" "}
                {m.method === "gcash" ? "GCash via PayMongo" : "Manual"} ·{" "}
                {m.count} payments
              </p>
              <b>
                {(Number(m.cents) / 100).toLocaleString("en-PH", {
                  style: "currency",
                  currency: "PHP",
                })}
              </b>
            </div>
          ))}
        </section>
        <section>
          <div className="line">
            <h2>Registrations · {rows.length}</h2>
            <small>
              {rows.filter((r) => r.access === "PENDING").length} pending
            </small>
          </div>
          <p>
            Verify the applicant’s email independently before accepting. Record
            only payments already received.
          </p>
          <div className="line">
            <div className="search">
              <Search />
              <input
                aria-label="Search customers"
                value={search}
                onChange={(e) => query(e.target.value)}
                placeholder="Search by email"
              />
            </div>
            <select
              aria-label="Registration status"
              value={filter}
              onChange={(e) => choose(e.target.value)}
            >
              {["All", "PENDING", "APPROVED", "REJECTED"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </div>
          {data && !view.length && (
            <p className="empty">
              {rows.length
                ? "No matching accounts"
                : "New registrations will appear here."}
            </p>
          )}
          {view.map((row) => (
            <div className="client" key={row.id}>
              <div>
                <b>{row.email}</b>
                <p>
                  Registered {new Date(row.createdAt).toLocaleDateString()} ·{" "}
                  {row.active
                    ? "Active now"
                    : row.signedIn
                      ? "Signed in"
                      : row.lastLogin
                        ? "Last login " +
                          new Date(row.lastLogin).toLocaleString()
                        : "No sign-ins"}
                </p>
              </div>
              <small>
                {row.activatedAt
                  ? row.validUntil
                    ? (Date.parse(row.validUntil) <= Date.now()
                        ? "Expired "
                        : "Until ") +
                      new Date(row.validUntil).toLocaleDateString()
                    : "Lifetime"
                  : row.issuedAt
                    ? "Key issued · " +
                      (row.termDays ? row.termDays + " days" : "Lifetime")
                    : row.access}
              </small>
              <div className="actions">
                {row.access === "PENDING" && action(row, "accept", "Accept")}
                {row.access === "APPROVED" && (
                  <>
                    {!row.activatedAt &&
                      action(
                        row,
                        "issue",
                        row.issuedAt ? "Replace key" : "Generate key",
                      )}
                    {row.issuedAt && action(row, "revoke", "Revoke")}
                    {row.activatedAt &&
                      row.validUntil &&
                      action(row, "renew", "Renew")}
                    {action(row, "payment", "Record payment")}
                  </>
                )}
                {action(row, "delete", "Delete")}
              </div>
            </div>
          ))}
        </section>
      </article>
      {dialog && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => show(undefined)}
        >
          <h2>{dialog.key ? "Copy this key now" : labels[dialog.action]}</h2>
          <p>{dialog.row.email}</p>
          {dialog.key ? (
            <>
              <p>Shown once. Send it privately to this customer.</p>
              <code>{dialog.key}</code>
              <button
                className="refresh"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(dialog.key!);
                    report("Copied");
                  } catch {
                    report("Select the key and copy it manually.");
                  }
                }}
              >
                Copy key
              </button>
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                wait(true);
                report("");
                const fields = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                try {
                  const { row, action } = dialog;
                  const result = await (action === "accept"
                    ? post("auth/review", { id: row.id, access: "APPROVED" })
                    : post("commercial", { id: row.id, action, ...fields }));
                  if (!result.ok) {
                    report(
                      result.status === 409
                        ? "Duplicate reference or account changed. Refresh and check."
                        : result.status === 503
                          ? "Provider unavailable. No payment recorded."
                          : "Unable to save. Check the amount and payment reference.",
                    );
                    return;
                  }
                  const output = await result.json();
                  show(output.key ? { ...dialog, key: output.key } : undefined);
                  await refresh();
                } catch {
                  report("Check the customer status before retrying.");
                } finally {
                  wait(false);
                }
              }}
            >
              {(dialog.action === "issue" || dialog.action === "renew") && (
                <label>
                  Subscription term
                  <select name="days" defaultValue="30">
                    {dialog.action === "issue" && (
                      <option value="0">Lifetime</option>
                    )}
                    {[30, 90, 365].map((days) => (
                      <option value={days} key={days}>
                        {days} days
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {dialog.action === "payment" || dialog.action === "renew" ? (
                <>
                  {dialog.action === "renew" && (
                    <p>
                      Extend from the later of today or the current expiry.
                      Submit a new paid receipt only once.
                    </p>
                  )}
                  <label>
                    Payment verification
                    <select name="method">
                      <option value="manual">Manually confirmed receipt</option>
                      <option disabled={!data?.gcash} value="gcash">
                        GCash via PayMongo{" "}
                        {data?.gcash ? "" : "· not configured"}
                      </option>
                    </select>
                  </label>
                  <label>
                    Amount received (PHP)
                    <span>
                      <input
                        required
                        name="amount"
                        type="number"
                        min="0.01"
                        max="9999999.99"
                        step="0.01"
                      />
                    </span>
                  </label>
                  <label>
                    Unique reference or PayMongo payment ID
                    <span>
                      <input
                        required
                        name="reference"
                        pattern="[a-zA-Z0-9._\-]{3,80}"
                        placeholder="Receipt ID"
                      />
                    </span>
                  </label>
                </>
              ) : (
                <p>
                  {
                    {
                      accept:
                        "The customer can sign in and enter a license key.",
                      delete:
                        "Remove this registration and end all sessions? Payment and audit records will be retained. This cannot be undone.",
                      issue:
                        "The selected term begins at activation. Any unused key will stop working.",
                      revoke: "End all sessions and invalidate the license?",
                    }[dialog.action]
                  }
                </p>
              )}
              <button className="refresh" disabled={busy}>
                {labels[dialog.action]}
              </button>
            </form>
          )}
          {message && <p role="status">{message}</p>}
          <button
            disabled={busy}
            className="alternate"
            onClick={() => show(undefined)}
          >
            {dialog.key ? "Done" : "Cancel"}
          </button>
        </dialog>
      )}
    </div>
  );
}
