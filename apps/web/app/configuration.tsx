import { useState } from "react";
import {
  templates,
  plan,
  sample,
  simulate,
  type Kind,
  type Snapshot,
} from "./planner";
import type { useRouterStatus } from "./monitor";
const initial = {
  serverProfile: "default",
  address: "192.168.60.1/24",
  port: "bridge-lan",
  network: "192.168.50.0/24",
  gateway: "192.168.50.1",
  resolver: "1.1.1.1",
  primary: "1.1.1.1",
  secondary: "1.0.0.1",
  target: "192.168.50.0/24",
  name: "GuestPlus",
  upload: "2",
  download: "5",
  shared: "1",
};
const labels = {
  serverProfile: "Server profile",
  address: "Host address / prefix",
  port: "Interface",
  network: "Network (CIDR)",
  gateway: "Gateway",
  resolver: "Client DNS",
  primary: "Primary DNS",
  secondary: "Secondary (optional)",
  name: "Name",
  target: "IPv4 target (CIDR)",
  upload: "Upload (Mbps)",
  download: "Download (Mbps)",
  shared: "Shared users",
};
export function Configuration({
  status,
  setup,
}: {
  status: ReturnType<typeof useRouterStatus>;
  setup: () => void;
}) {
  const [kind, choose] = useState<Kind>("profile");
  const [values, set] = useState(initial);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [approved, approve] = useState(false);
  const [log, record] = useState<string[]>([]);
  const [preview, show] = useState<{
    snapshot: Snapshot;
    live: boolean;
    diff: ReturnType<typeof plan>;
    at: number;
  }>();
  const [job, save] = useState<ReturnType<typeof simulate>>();
  const input = Object.fromEntries(
    templates[kind].fields.map((k) => [k, values[k]]),
  );
  function event(text: string) {
    record((prev) => [new Date().toISOString() + " · " + text, ...prev]);
  }
  function clear() {
    show(undefined);
    warn("");
    approve(false);
    save(undefined);
  }
  async function inspect(live: boolean) {
    clear();
    wait(true);
    try {
      const snapshot: Snapshot = live
        ? await status.inspectConfig(kind)
        : sample;
      const diff = plan(snapshot, kind, input);
      show({ snapshot, live, diff, at: Date.now() });
      event(
        (live ? "Inspection" : "Sample") +
          " · " +
          snapshot.identity +
          " · " +
          kind +
          " v1 · " +
          diff.result +
          " · " +
          JSON.stringify(diff.after),
      );
    } catch (e) {
      const reason = e instanceof Error ? e.message : "";
      const detail =
        reason === "404"
          ? "Update the connector below and pair again."
          : reason === "503"
            ? "Router inspection failed. Check read access."
            : reason || "Inspection failed.";
      warn(detail);
      event("Blocked · " + detail);
    } finally {
      wait(false);
    }
  }
  async function run() {
    if (!approved || !preview || busy) return;
    wait(true);
    approve(false);
    try {
      const snapshot = preview.live ? await status.inspectConfig(kind) : sample;
      if (
        Date.now() - preview.at > 120000 ||
        JSON.stringify(snapshot) !== JSON.stringify(preview.snapshot)
      )
        throw Error("stale");
      const result = simulate(snapshot, kind, input);
      save(result);
      event(
        "Approved simulation · Local snapshot copied · Verified " +
          kind +
          " " +
          JSON.stringify(preview.diff.after),
      );
    } catch {
      clear();
      warn("Inspection expired, changed or failed. Run a new preview.");
      event("Simulation blocked");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="inventory sales config">
      <p>
        Read-only · RouterOS 7.22.1 stable. Simulations use a temporary copy in
        this tab. No router writes or full router backups.
      </p>
      <fieldset disabled={busy || !!job}>
        <label>
          Template · revision 1
          <select
            value={kind}
            onChange={(e) => {
              clear();
              choose(e.target.value as Kind);
              set({
                ...initial,
                port: e.target.value === "nat" ? "wan" : initial.port,
                name:
                  e.target.value === "identity"
                    ? "RB4011-Lab"
                    : e.target.value === "queue"
                      ? "GuestLimit"
                      : "GuestPlus",
              });
            }}
          >
            {Object.entries(templates).map(([id, t]) => (
              <option key={id} value={id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        <small>{templates[kind].risk}</small>
        <div className="params">
          {templates[kind].fields.map((k) => (
            <label key={k}>
              {labels[k]}
              <input
                value={values[k]}
                inputMode={
                  ["upload", "download", "shared"].includes(k)
                    ? "numeric"
                    : "text"
                }
                onChange={(e) => {
                  clear();
                  set({ ...values, [k]: e.target.value });
                }}
              />
            </label>
          ))}
        </div>
        <button className="refresh" onClick={() => inspect(false)}>
          Try sample
        </button>
        <button
          className="refresh"
          onClick={status.paired ? () => inspect(true) : setup}
        >
          {status.paired ? "Inspect router" : "Pair connector"}
        </button>
      </fieldset>
      {busy && <p role="status">Checking configuration…</p>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <section>
          <small>
            {preview.live ? "Router inspection" : "Sample data"} ·{" "}
            {preview.snapshot.identity} · {preview.snapshot.version}
          </small>
          <h2>{preview.diff.result}</h2>
          {"ordering" in preview.diff && <p>{preview.diff.ordering}</p>}
          <p>Before</p>
          <pre>{JSON.stringify(preview.diff.before, null, 2)}</pre>
          <p>Proposed</p>
          <pre>{JSON.stringify(preview.diff.after, null, 2)}</pre>
          {preview.diff.result === "Conflict" && (
            <p>
              {kind === "filter" || kind === "nat"
                ? "Existing rule may duplicate this match. Check order and conditions in WinBox."
                : kind === "hotspot"
                  ? "Server name or interface already in use."
                  : kind === "queue"
                    ? "Queue name or target overlaps an existing rule. Check the matching queues above."
                    : kind === "address" || kind === "dhcp"
                      ? "Existing network overlaps this proposal. Review the matching records above."
                      : "Name already in use. Choose another name."}
            </p>
          )}
          {job ? (
            <>
              {preview.live && (
                <>
                  <p>
                    Local execution requires a separate operator account and
                    terminal approval. This file includes private inspection
                    data. Keep it local.
                  </p>
                  <button
                    className="refresh"
                    onClick={() => {
                      const link = document.createElement("a");
                      link.href = URL.createObjectURL(
                        new Blob(
                          [
                            JSON.stringify({
                              revision: 1,
                              kind,
                              input,
                              snapshot: preview.snapshot,
                              at: preview.at,
                            }),
                          ],
                          { type: "application/json" },
                        ),
                      );
                      link.download = "TikControl-plan.json";
                      link.click();
                      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
                    }}
                  >
                    Save operator plan
                  </button>
                </>
              )}
              {preview.live && (
                <p>
                  <a
                    style={{ color: "white" }}
                    href="/tikcontrol-operator.txt"
                    download="TikControl-Operator.cjs"
                  >
                    Download local operator
                  </a>{" "}
                  · Lab testing only. Plan expires ten minutes after inspection.
                  Review the recovery guide before using it.
                </p>
              )}
              <p role="status">
                Simulation verified. The original router is unchanged.
              </p>
              <button
                disabled={busy}
                className="refresh"
                onClick={() => {
                  const restored = structuredClone(job.backup);
                  if (
                    JSON.stringify(restored) !==
                    JSON.stringify(preview.snapshot)
                  )
                    return warn("Restore verification failed.");
                  show({ ...preview, snapshot: restored });
                  save(undefined);
                  event("Local copy restored and verified");
                }}
              >
                Roll back simulation
              </button>
            </>
          ) : (
            ["Create", "Rename", "Update"].includes(preview.diff.result) && (
              <>
                <label>
                  <input
                    style={{ width: "auto" }}
                    type="checkbox"
                    disabled={busy}
                    checked={approved}
                    onChange={(e) => approve(e.target.checked)}
                  />{" "}
                  Approve this simulation only
                </label>
                <button
                  className="refresh"
                  disabled={!approved || busy}
                  onClick={run}
                >
                  Simulate and verify
                </button>
              </>
            )
          )}
        </section>
      )}
      <details>
        <summary>Session activity ({log.length})</summary>
        {log.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </details>
      <button className="refresh" onClick={status.download}>
        Download updated connector
      </button>
    </div>
  );
}
