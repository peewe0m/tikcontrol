async function configurationRead(read, url) {
  const req = { method: "GET", url };
  function finish(status, data) {
    if (status !== 200) throw Error("Inspection failed");
    return data;
  }
  if (req.method === "GET" && (req.url === "/network" || req.url === "/dns")) {
    try {
      const [resources, identities] = await Promise.all([
        read("system/resource?.proplist=version"),
        read("system/identity?.proplist=name"),
      ]);
      if (resources.length !== 1 || identities.length !== 1) return finish(503);
      const meta = {
        version: resources[0].version,
        identity: identities[0].name,
        profiles: [],
      };
      if (req.url === "/dns") {
        const rows = await read("ip/dns?.proplist=servers,use-doh-server");
        if (rows.length !== 1 || typeof rows[0].servers !== "string")
          return finish(503);
        return finish(200, {
          ...meta,
          dns: {
            servers: rows[0].servers,
            doh: Boolean(rows[0]["use-doh-server"]),
          },
        });
      }
      const [ports, addresses, networks] = await Promise.all([
        read("interface?.proplist=name,disabled"),
        read("ip/address?.proplist=address,interface,disabled,dynamic"),
        read("ip/dhcp-server/network?.proplist=address,gateway,dns-server"),
      ]);
      return finish(200, {
        ...meta,
        interfaces: ports
          .filter((p) => p.disabled === "false")
          .map((p) => p.name),
        addresses: addresses.map((a) => ({
          address: a.address,
          port: a.interface,
          disabled: a.disabled,
          dynamic: a.dynamic,
        })),
        networks: networks.map((n) => ({
          network: n.address,
          gateway: n.gateway,
          resolver: n["dns-server"],
        })),
      });
    } catch {
      return finish(503);
    }
  }
  if (
    req.method === "GET" &&
    (req.url === "/configuration" || req.url === "/queues")
  ) {
    try {
      const queueMode = req.url === "/queues";
      const [resources, identities, rows] = await Promise.all([
        read("system/resource?.proplist=version"),
        read("system/identity?.proplist=name"),
        read(
          queueMode
            ? "queue/simple?.proplist=name,target,max-limit,parent,disabled,dynamic"
            : "ip/hotspot/user/profile?.proplist=name,rate-limit,shared-users",
        ),
      ]);
      if (resources.length !== 1 || identities.length !== 1) return finish(503);
      return finish(200, {
        version: resources[0].version,
        identity: identities[0].name,
        queues: queueMode
          ? rows.map((row) => ({
              name: row.name,
              target: row.target,
              limit: row["max-limit"],
              parent: row.parent,
              disabled: row.disabled,
              dynamic: row.dynamic,
            }))
          : undefined,
        profiles: queueMode
          ? []
          : rows.map((row) => ({
              name: row.name,
              rate: row["rate-limit"] ?? "",
              shared: row["shared-users"],
            })),
      });
    } catch {
      return finish(503);
    }
  }
  if (!["/filter", "/nat", "/hotspot"].includes(url))
    throw Error("Unsupported inspection");
  const [resources, identities, ports] = await Promise.all([
    read("system/resource?.proplist=version"),
    read("system/identity?.proplist=name"),
    read("interface?.proplist=name,disabled"),
  ]);
  if (resources.length !== 1 || identities.length !== 1)
    throw Error("Missing identity");
  const meta = {
    version: resources[0].version,
    identity: identities[0].name,
    profiles: [],
    interfaces: ports.filter((p) => p.disabled === "false").map((p) => p.name),
  };
  if (url === "/hotspot") {
    const [servers, profiles] = await Promise.all([
      read("ip/hotspot?.proplist=name,interface,profile,disabled"),
      read("ip/hotspot/profile?.proplist=name"),
    ]);
    return {
      ...meta,
      serverProfiles: profiles.map((p) => p.name),
      servers: servers.map((v) => ({
        name: v.name,
        port: v.interface,
        serverProfile: v.profile,
        disabled: v.disabled,
      })),
    };
  }
  const nat = url === "/nat";
  const rows = await read(nat ? "ip/firewall/nat" : "ip/firewall/filter");
  const direction = nat ? "out-interface" : "in-interface";
  const known = [
    ".id",
    "chain",
    "action",
    direction,
    "src-address",
    "connection-state",
    "disabled",
    "comment",
    "bytes",
    "packets",
    "log",
    "log-prefix",
    "invalid",
    "dynamic",
  ];
  return {
    ...meta,
    rules: rows.map((r) => {
      if (!r.chain || !r.action || !["true", "false"].includes(r.disabled))
        throw Error("Malformed rule");
      return {
        chain: r.chain,
        action: r.action,
        port: r[direction] ?? "",
        source: r["src-address"] ?? "",
        state: r["connection-state"] ?? "",
        disabled: r.disabled,
        extra:
          ["log", "invalid", "dynamic"].some((k) => r[k] === "true") ||
          Object.keys(r).some((k) => !known.includes(k)),
      };
    }),
  };
}
