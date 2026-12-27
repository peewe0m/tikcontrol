import { useEffect, useState } from "react";
import { api } from "./session";
import { peso } from "./sales";
type Branch = {
  id: string;
  name: string;
  assignments: { role: string; employee: { email: string } }[];
};
type Access = {
  id: string;
  name: string;
  role: string;
  day: string;
  rows: { source: string; cents: string }[];
};
export function Shared() {
  const [items, set] = useState<Access[]>([]);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const r = await api("team/mine");
        if (!r.ok) throw Error();
        const rows = await r.json();
        if (active) set(rows);
      } catch {
        if (active) set([]);
      }
    }
    void load();
    const t = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);
  if (!items.length) return null;
  return (
    <section>
      <h3>Shared branches · today</h3>
      {items.map((i) => (
        <article key={i.id}>
          <strong>
            {i.name} · {i.role}
          </strong>
          <p>{i.day} · Manila</p>
          {!i.rows.length && <p>No readings shared today.</p>}
          {i.rows.map((r) => (
            <p key={r.source}>
              {r.source} · {peso(r.cents)}
            </p>
          ))}
        </article>
      ))}
    </section>
  );
}
export function Team() {
  const [branches, set] = useState<Branch[]>([]),
    [message, tell] = useState(""),
    [rev, refresh] = useState(0);
  useEffect(() => {
    api("team")
      .then(async (r) => {
        if (!r.ok) throw Error();
        set(await r.json());
      })
      .catch(() => tell("Could not load team."));
  }, [rev]);
  async function save(branchId: string, email: string, role: string) {
    const branch = branches.find((b) => b.id === branchId);
    if (!branch || !confirm(role + " · " + email + " · " + branch.name + "?"))
      return;
    try {
      const r = await api("team", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-TikControl": "1" },
        body: JSON.stringify({ branchId, email, role }),
      });
      if (!r.ok) throw Error();
      tell("Branch permissions updated.");
      refresh((n) => n + 1);
    } catch {
      tell("Check the branch and approved employee email.");
    }
  }
  return (
    <div className="monitor">
      <Shared />
      <h3>Employee access</h3>
      <p>
        Staff see today's JuanFi counter. Managers also see receipts, individual
        coin totals, cash and expenses for this branch. Both roles are read
        only.
      </p>
      {!branches.length ? (
        <p>Create a branch in Branch sales first.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save(
              String(f.get("branch")),
              String(f.get("email")),
              String(f.get("role")),
            );
          }}
        >
          <label>
            Branch
            <select name="branch">
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Approved employee email
            <input name="email" type="email" required />
          </label>
          <label>
            Role
            <select name="role">
              <option>Staff</option>
              <option>Manager</option>
            </select>
          </label>
          <button className="refresh">Save access</button>
        </form>
      )}
      <p role="status">{message}</p>
      {branches.map((b) =>
        b.assignments.map((a) => (
          <p key={b.id + a.employee.email}>
            {b.name} · {a.employee.email} · {a.role}{" "}
            <button
              className="refresh"
              onClick={() => save(b.id, a.employee.email, "Revoke")}
            >
              Revoke
            </button>
          </p>
        )),
      )}
    </div>
  );
}
