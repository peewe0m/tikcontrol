export const templates = {
  filter: {
    title: "Firewall · drop invalid forwards",
    fields: ["port"],
    risk: "Stages a disabled rule at the end of forward for invalid connections entering this interface. Earlier accepts and FastTrack can bypass it. Router input stays untouched.",
  },
  nat: {
    title: "NAT · outbound masquerade",
    fields: ["network", "port"],
    risk: "Stages a disabled srcnat rule at the end. Verify the egress interface, VPN exemptions and earlier NAT rules before enabling.",
  },
  hotspot: {
    title: "Hotspot server",
    fields: ["name", "port", "serverProfile"],
    risk: "Stages a disabled server using an existing server profile. Check DHCP, portal files and independent management access before enabling.",
  },
  address: {
    title: "IPv4 address",
    fields: ["address", "port"],
    risk: "Adds a private IPv4 address. Check connected routes and management access before deployment.",
  },
  dhcp: {
    title: "DHCP network",
    fields: ["network", "gateway", "resolver"],
    risk: "Provides settings on lease renewal. Does not create a pool or enable a DHCP server.",
  },
  dns: {
    title: "DNS upstream servers",
    fields: ["primary", "secondary"],
    risk: "Replaces the static resolver list in the simulation. Check DNS reachability and provider trust. Dynamic resolvers stay unchanged.",
  },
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
type Rule = {
  chain: string;
  action: string;
  port: string;
  source: string;
  state: string;
  disabled: string;
  extra: boolean;
};
export type Snapshot = {
  rules?: Rule[];
  servers?: {
    name: string;
    port: string;
    serverProfile: string;
    disabled: string;
  }[];
  serverProfiles?: string[];
  addresses?: {
    address: string;
    port: string;
    disabled: string;
    dynamic: string;
  }[];
  interfaces?: string[];
  networks?: { network: string; gateway: string; resolver: string }[];
  dns?: { servers: string; doh: boolean };
  queues?: Queue[];
  version: string;
  identity: string;
  profiles: Profile[];
};
export const sample: Snapshot = {
  version: "7.22.1 (stable)",
  identity: "Training-RB4011",
  interfaces: ["bridge-lan", "wan"],
  rules: [],
  servers: [],
  serverProfiles: ["default"],
  addresses: [
    {
      address: "192.168.50.1/24",
      port: "bridge-lan",
      disabled: "false",
      dynamic: "false",
    },
  ],
  networks: [
    {
      network: "192.168.40.0/24",
      gateway: "192.168.40.1",
      resolver: "1.1.1.1",
    },
  ],
  dns: { servers: "9.9.9.9", doh: false },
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
  if (kind === "filter" || kind === "nat" || kind === "hotspot")
    return staged(s, kind, input);
  if (kind === "dns" || kind === "address" || kind === "dhcp")
    return networkPlan(s, kind, input);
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
  if (!["Create", "Rename", "Update"].includes(diff.result))
    throw Error("No permitted change.");
  const backup = structuredClone(source);
  const copy = structuredClone(backup);
  if (typeof diff.after === "string") copy.identity = diff.after;
  else if ("chain" in diff.after) copy.rules!.push(diff.after);
  else if ("serverProfile" in diff.after) copy.servers!.push(diff.after);
  else if ("servers" in diff.after) copy.dns = diff.after;
  else if ("address" in diff.after) copy.addresses!.push(diff.after);
  else if ("network" in diff.after) copy.networks!.push(diff.after);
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

function host(text: string) {
  const r = typeof text === "string" && !text.includes("/") && range(text);
  if (
    !r ||
    r.address < 2 ** 24 ||
    r.address >= 224 * 2 ** 24 ||
    Math.floor(r.address / 2 ** 24) === 127
  )
    throw Error("Enter a valid unicast IPv4 address.");
  return r.address;
}
function networkPlan(
  s: Snapshot,
  kind: "dns" | "address" | "dhcp",
  input: Record<string, string>,
) {
  if (kind === "dns") {
    const { primary, secondary } = input;
    host(primary);
    if (secondary !== "") host(secondary);
    if (primary === secondary) throw Error("Choose distinct DNS servers.");
    if (typeof s.dns?.servers !== "string" || s.dns.doh !== false)
      throw Error(
        "Check DNS access and DNS over HTTPS settings. This template requires standard DNS.",
      );
    const after = {
      servers: [primary, secondary].filter(Boolean).join(","),
      doh: false,
    };
    return {
      result: s.dns.servers === after.servers ? "Unchanged" : "Update",
      before: s.dns,
      after,
    };
  }
  const { address, port, network, gateway, resolver } = input;
  const value = kind === "address" ? address : network;
  const r = typeof value === "string" && range(value);
  if (
    !r ||
    +r.prefix < 8 ||
    +r.prefix > 30 ||
    !["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].some((c) => {
      const p = range(c)!;
      return p.start <= r.start && r.end <= p.end;
    })
  )
    throw Error(
      "Use a private IPv4 network with an explicit /8 to /30 prefix.",
    );
  if (
    !Array.isArray(s.addresses) ||
    !Array.isArray(s.networks) ||
    !Array.isArray(s.interfaces)
  )
    throw Error("Incomplete network inspection.");
  const overlaps = (text: string) => {
    const existing =
      typeof text === "string" && text.includes("/") && range(text);
    if (!existing) throw Error("Cannot verify an existing network.");
    return existing.start <= r.end && existing.end >= r.start;
  };
  const addresses = s.addresses.filter((a) => overlaps(a.address));
  const networks = s.networks.filter((n) => overlaps(n.network));
  if (kind === "address") {
    if (r.address === r.start || r.address === r.end)
      throw Error("Use a host address, not the network or broadcast address.");
    if (typeof port !== "string" || !port || !s.interfaces.includes(port))
      throw Error(
        "Choose an existing enabled interface. Sample interface: bridge-lan.",
      );
    const after = { address, port, disabled: "false", dynamic: "false" };
    const a = addresses[0];
    const same =
      addresses.length === 1 &&
      a.address === address &&
      a.port === port &&
      a.disabled === "false" &&
      a.dynamic === "false";
    const matches = [...addresses, ...networks];
    return {
      result: same ? "Unchanged" : matches.length ? "Conflict" : "Create",
      before: matches.length ? matches : null,
      after,
    };
  }
  if (r.address !== r.start)
    throw Error("Enter the network boundary for DHCP.");
  const g = host(gateway);
  const d = host(resolver);
  if (d === r.start || d === r.end)
    throw Error("Client DNS cannot use the network or broadcast address.");
  if (
    g <= r.start ||
    g >= r.end ||
    addresses.length !== 1 ||
    addresses[0].disabled !== "false" ||
    addresses[0].dynamic !== "false" ||
    addresses[0].address !== gateway + "/" + r.prefix ||
    !s.interfaces.includes(addresses[0].port)
  )
    throw Error(
      "Gateway must match one enabled static router address on this exact subnet.",
    );
  const after = { network, gateway, resolver };
  const n = networks[0];
  const same =
    networks.length === 1 &&
    n.network === network &&
    n.gateway === gateway &&
    n.resolver === resolver;
  return {
    result: same ? "Unchanged" : networks.length ? "Conflict" : "Create",
    before: networks.length ? networks : null,
    after,
  };
}

function staged(
  s: Snapshot,
  kind: "hotspot" | "filter" | "nat",
  input: Record<string, string>,
) {
  const { port, name, serverProfile, network } = input;
  if (typeof port !== "string" || !port || !s.interfaces?.includes(port))
    throw Error("Choose an enabled interface by exact name.");
  if (kind === "hotspot") {
    if (
      !s.servers ||
      typeof name !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(name) ||
      typeof serverProfile !== "string" ||
      !s.serverProfiles?.includes(serverProfile)
    )
      throw Error("Check the hotspot name and existing server profile.");
    const after = { name, port, serverProfile, disabled: "true" };
    const matches = s.servers.filter(
      (v) => v.name.toLowerCase() === name.toLowerCase() || v.port === port,
    );
    const one = matches[0];
    return {
      result: !one
        ? "Create"
        : matches.length === 1 &&
            one.name === name &&
            one.port === port &&
            one.serverProfile === serverProfile &&
            one.disabled === "true"
          ? "Unchanged"
          : "Conflict",
      before: matches,
      after,
    };
  }
  const nat = kind === "nat";
  if (!Array.isArray(s.rules)) throw Error("Firewall inspection unavailable.");
  if (nat) {
    const r = typeof network === "string" && range(network);
    if (
      !r ||
      r.start !== r.address ||
      +r.prefix > 30 ||
      !["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"].some((c) => {
        const p = range(c)!;
        return p.start <= r.start && r.end <= p.end;
      })
    )
      throw Error("Use an aligned private source subnet through /30.");
  }
  const after: Rule = {
    chain: nat ? "srcnat" : "forward",
    action: nat ? "masquerade" : "drop",
    port,
    source: nat ? network : "",
    state: nat ? "" : "invalid",
    disabled: "true",
    extra: false,
  };
  const chain = s.rules
    .map((r, i) => ({ ...r, position: i + 1 }))
    .filter((r) => r.chain === after.chain);
  const matches = chain.filter(
    (r) =>
      r.action === after.action &&
      r.port === port &&
      r.source === after.source &&
      r.state === after.state,
  );
  const earlier = chain.filter(
    (r) =>
      r.disabled !== "true" &&
      (!r.port || r.port === port || r.port.startsWith("!")),
  );
  const ordering =
    "Append at table position " +
    (s.rules.length + 1) +
    ". Earlier enabled rules in " +
    after.chain +
    " that may affect traffic: " +
    (earlier.map((r) => "#" + r.position + " " + r.action).join(", ") ||
      "none detected") +
    ". Check jumps and interface lists manually.";
  return {
    result:
      matches.length === 0
        ? "Create"
        : matches.length === 1 &&
            !matches[0].extra &&
            matches[0].disabled === "true"
          ? "Unchanged"
          : "Conflict",
    before: chain,
    after,
    ordering,
  };
}
