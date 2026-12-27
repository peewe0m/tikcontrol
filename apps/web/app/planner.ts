export const templates = {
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
export type Snapshot = {
  version: string;
  identity: string;
  profiles: Profile[];
};
export const sample: Snapshot = {
  version: "7.22.1 (stable)",
  identity: "Training-RB4011",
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
    ![upload, download, shared].every(
      (v) => typeof v === "string" && /^[1-9]\d{0,2}$/.test(v),
    )
  )
    throw Error("Rates and shared users must be whole numbers from 1 to 999.");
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
  else copy.profiles.push(diff.after);
  if (plan(copy, kind, input).result !== "Unchanged")
    throw Error("Verification failed");
  return { backup, copy };
}
