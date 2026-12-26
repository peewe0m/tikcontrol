import { useState, useEffect } from "react";
import { api } from "./session";
type Row = {
  id: string;
  email: string;
  createdAt: string;
  access: "PENDING" | "APPROVED" | "REJECTED";
};
export function Registrations() {
  const [rows, set] = useState<Row[]>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function refresh() {
    try {
      const r = await api("auth/registrations");
      if (!r.ok) throw Error();
      set(await r.json());
      warn("");
    } catch {
      warn("Unable to load registrations. Please refresh.");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function decide(row: Row, access: string) {
    if (
      !confirm(
        (access === "APPROVED" ? "Approve " : "Reject ") + row.email + "?",
      )
    )
      return;
    wait(true);
    try {
      const r = await api("auth/review", {
        method: "POST",
        headers: { "content-type": "application/json", "x-tikcontrol": "1" },
        body: JSON.stringify({ id: row.id, access }),
      });
      if (!r.ok) throw Error();
      await refresh();
    } catch {
      warn("Could not save the decision. Refresh and check the request.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="requests">
      <p>
        Master admin ·{" "}
        {rows?.filter((r) => r.access === "PENDING").length ?? "…"} pending
      </p>
      <p>
        Verify each email with the applicant before approving. Email ownership
        is not checked automatically.
      </p>
      {error && <p role="alert">{error}</p>}
      {rows?.length === 0 && <p>No registrations yet.</p>}
      {rows?.map((row) => (
        <section key={row.id}>
          <b>{row.email}</b>
          <p>
            {new Date(row.createdAt).toLocaleDateString()} · {row.access}
          </p>
          {row.access === "PENDING" && (
            <div className="line">
              <button
                disabled={busy}
                className="mode"
                onClick={() => decide(row, "REJECTED")}
              >
                Reject
              </button>
              <button
                disabled={busy}
                className="mode active"
                onClick={() => decide(row, "APPROVED")}
              >
                Approve
              </button>
            </div>
          )}
        </section>
      ))}
      <button className="refresh" disabled={busy} onClick={refresh}>
        Refresh requests
      </button>
    </div>
  );
}
