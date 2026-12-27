import { useState, useEffect } from "react";
import { api } from "./session";
import { peso } from "./sales";
type Order = {
  id: string;
  minutes: number;
  cents: number;
  createdAt: string;
  link: string | null;
  paidAt: string | null;
};
export function Checkout({ branchId }: { branchId: string }) {
  const [orders, set] = useState<Order[]>(),
    [message, tell] = useState(""),
    [code, reveal] = useState(""),
    [busy, wait] = useState(false),
    [rev, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    api("checkout")
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (active && result.branchId === branchId) set(result.orders);
      })
      .catch(() => {
        if (active) tell("Cannot load GCash settings.");
      });
    return () => {
      active = false;
    };
  }, [branchId, rev]);
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => reveal(""), 60000);
    return () => clearTimeout(timer);
  }, [code]);
  async function submit(body: object) {
    wait(true);
    tell("");
    reveal("");
    try {
      const r = await api("checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-TikControl": "1" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      const result = await r.json();
      if (result.code) reveal(result.code);
      else tell("Checkout reserved. Share only the PayMongo link.");
    } catch {
      tell(
        "No voucher released. Check payment status, the exact promo and router availability. Review uncertain orders before retrying.",
      );
    } finally {
      wait(false);
      refresh((n) => n + 1);
    }
  }
  if (!orders)
    return <p>{message || "GCash checkout is disabled for this branch."}</p>;
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) reveal("");
      }}
    >
      <summary>GCash · live voucher checkout</summary>
      <p>
        Reserve one private, unused TikControl time voucher. Keep it separate
        from printed stock. Give the buyer the checkout link, then verify
        payment here.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form),
            minutes = Number(f.get("minutes")),
            cents = Math.round(Number(f.get("amount")) * 100);
          if (
            !confirm(
              "Create a live PayMongo checkout for " +
                peso(cents) +
                " · " +
                minutes +
                " minutes?",
            )
          )
            return;
          void submit({
            action: "create",
            code: f.get("code"),
            minutes,
            cents,
          });
          form.reset();
        }}
      >
        <label>
          Private voucher
          <input
            type="password"
            autoComplete="off"
            required
            name="code"
            pattern="[A-HJ-NP-Z2-9]{16}"
          />
        </label>
        <label>
          Minutes
          <input required type="number" name="minutes" min="1" />
        </label>
        <label>
          Price in PHP
          <input required type="number" min="1" step="0.01" name="amount" />
        </label>
        <button className="refresh" disabled={busy}>
          Create live checkout
        </button>
      </form>
      <p role="status">{message}</p>
      {code && (
        <p>
          Verified voucher · <strong>{code}</strong>{" "}
          <button onClick={() => reveal("")}>Hide</button>
        </p>
      )}
      {orders.map((o) => (
        <article key={o.id}>
          <p>
            {new Date(o.createdAt).toLocaleString()} · {o.id.slice(0, 8)} ·{" "}
            {peso(o.cents)} · {o.minutes} min
          </p>
          {!o.link ? (
            <p>Reservation needs merchant review. Do not resell.</p>
          ) : (
            <>
              {!o.paidAt && (
                <a href={o.link} rel="noreferrer" target="_blank">
                  Open PayMongo checkout
                </a>
              )}
              <button
                className="refresh"
                disabled={busy}
                onClick={() => submit({ action: "check", id: o.id })}
              >
                {o.paidAt
                  ? "Recheck and show same voucher"
                  : "Verify and release voucher"}
              </button>
            </>
          )}
        </article>
      ))}
    </details>
  );
}
