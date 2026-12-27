export const templates = {
  queue: {
    title: "Simple queue · bandwidth",
    risk: "Caps total upload and download across the target. Check queue order, dynamic hotspot limits and FastTrack before deployment.",
    fields: ["name", "target", "upload", "download"],
  },
  profile: {
    title: "Hotspot user profile",
    risk: "Adds an unused profile. No users are reassigned.",
    fields: ["name", "upload", "download", "shared"],
  },
  identity: {
    title: "Router identity",
    risk: "Renaming can disrupt monitoring and scripts that depend on the router name.",
    fields: ["name"],
  },
} as const;
export type Kind = keyof typeof templates;
type Profile = { name: string; rate: string; shared: string };
type Queue = {
  name: string;
  target: string;
  limit: string;
  disabled: string;
  dynamic: string;
  parent: string;
};
export type Snapshot = {
  queues?: Queue[];
  version: string;
  identity: string;
  profiles: Profile[];
};
export const sample: Snapshot = {
  version: "7.22.1 (stable)",
  identity: "Training-RB4011",
  queues: [
    {
      name: "Office",
      target: "192.168.40.0/24",
      limit: "5M/10M",
      disabled: "false",
      dynamic: "false",
      parent: "none",
    },
  ],
  profiles: [{ name: "Guest", rate: "2M/5M", shared: "1" }],
};
export function plan(s: Snapshot, kind: Kind, input: Record<string, string>) {
  if (
    !Object.hasOwn(templates, kind) ||
    Object.keys(input).some(
      (k) => !(templates[kind].fields as readonly string[]).includes(k),
    )
  )
    throw Error("Unsupported template or field.");
  if (
    typeof s.version !== "string" ||
    !/^7\.22\.1(?: \(stable\))?$/.test(s.version)
  )
    throw Error("Revision 1 supports RouterOS 7.22.1 stable only.");
  if (
    typeof s.identity !== "string" ||
    !s.identity ||
    !Array.isArray(s.profiles) ||
    s.profiles.some(
      (p) =>
        typeof p.name !== "string" ||
        !p.name ||
        typeof p.rate !== "string" ||
        typeof p.shared !== "string" ||
        !/^\d+$/.test(p.shared),
    )
  )
    throw Error("Incomplete inspection. Check profile fields and read access.");
  const { name, upload, download, shared } = input;
  if (
    typeof name !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(name)
  )
    throw Error(
      "Use 1–40 letters, digits, underscores or hyphens. Start with a letter or digit.",
    );
  if (kind === "identity")
    return {
      result: name === s.identity ? "Unchanged" : "Rename",
      before: s.identity,
      after: name,
    };
  if (
    !(kind === "queue" ? [upload, download] : [upload, download, shared]).every(
      (v) => typeof v === "string" && /^[1-9]\d{0,2}$/.test(v),
    )
  )
    throw Error("Rates and shared users must be whole numbers from 1 to 999.");
  if (kind === "queue")
    return queuePlan(
      s.queues,
      name,
      input.target,
      upload + "M/" + download + "M",
    );
  const after = { name, rate: upload + "M/" + download + "M", shared };
  const matches = s.profiles.filter(
    (p) => p.name.toLowerCase() === name.toLowerCase(),
  );
  const before = matches[0];
  const result = !before
    ? "Create"
    : matches.length === 1 &&
        before.name === name &&
        before.rate === after.rate &&
        before.shared === shared
      ? "Unchanged"
      : "Conflict";
  return { result, before: matches.length ? matches : null, after };
}
export function simulate(
  source: Snapshot,
  kind: Kind,
  input: Record<string, string>,
) {
  const diff = plan(source, kind, input);
  if (!["Create", "Rename"].includes(diff.result))
    throw Error("No permitted change.");
  const backup = structuredClone(source);
  const copy = structuredClone(backup);
  if (typeof diff.after === "string") copy.identity = diff.after;
  else if ("target" in diff.after) copy.queues!.push(diff.after);
  else copy.profiles.push(diff.after);
  if (plan(copy, kind, input).result !== "Unchanged")
    throw Error("Verification failed");
  return { backup, copy };
}

// Arithmetic ranges avoid signed 32-bit comparisons for high IPv4 addresses.
function range(value: string) {
  const [ip, prefix = "32", ...extra] = value.split("/");
  const octets = ip.split(".");
  if (
    extra.length ||
    !/^(0|[1-9]\d?)$/.test(prefix) ||
    Number(prefix) > 32 ||
    octets.length !== 4 ||
    octets.some((n) => !/^(0|[1-9]\d{0,2})$/.test(n) || Number(n) > 255)
  )
    return null;
  const address = octets.reduce((n, x) => n * 256 + Number(x), 0);
  const size = 2 ** (32 - Number(prefix));
  const start = Math.floor(address / size) * size;
  return { start, end: start + size - 1, address, ip, prefix };
}
function queuePlan(
  rows: Queue[] | undefined,
  name: string,
  target: string,
  limit: string,
) {
  if (!Array.isArray(rows))
    throw Error(
      "Download the updated connector and pair again to inspect queues.",
    );
  const proposed = typeof target === "string" && range(target);
  if (
    !proposed ||
    proposed.start !== proposed.address ||
    Number(proposed.prefix) < 8 ||
    proposed.start < 2 ** 24 ||
    proposed.start >= 224 * 2 ** 24 ||
    Math.floor(proposed.start / 2 ** 24) === 127
  )
    throw Error(
      "Enter an IPv4 host or aligned network from /8 to /32, e.g. 192.168.50.0/24.",
    );
  const after = {
    name,
    target: proposed.ip + "/" + proposed.prefix,
    limit,
    parent: "none",
    disabled: "false",
    dynamic: "false",
  };
  const matches = rows.filter((row) => {
    if (
      !row ||
      typeof row.name !== "string" ||
      !row.name ||
      typeof row.target !== "string"
    )
      throw Error("Incomplete queue inspection.");
    const ranges = row.target.split(",").map((x) => range(x.trim()));
    if (ranges.some((r) => !r))
      throw Error(
        "Queue " +
          row.name +
          " has an unsupported target. Review it in WinBox before proceeding.",
      );
    return (
      row.name.toLowerCase() === name.toLowerCase() ||
      ranges.some(
        (r) => r && r.start <= proposed.end && proposed.start <= r.end,
      )
    );
  });
  const one = matches[0];
  const same =
    matches.length === 1 &&
    one.name === name &&
    one.target === after.target &&
    one.limit === limit &&
    one.parent === "none" &&
    one.disabled === "false" &&
    one.dynamic === "false";
  return {
    result: !matches.length ? "Create" : same ? "Unchanged" : "Conflict",
    before: matches.length ? matches : null,
    after,
  };
}
