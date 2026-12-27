async function registry(read) {
  const [r, n, clock, profiles, users, active] = await Promise.all([
    read("system/resource?.proplist=version"),
    read("system/identity?.proplist=name"),
    read("system/clock?.proplist=date"),
    read("ip/hotspot/user/profile?.proplist=name"),
    read(
      "ip/hotspot/user?.proplist=.id,name,profile,disabled,dynamic,uptime,limit-uptime,bytes-in,bytes-out,limit-bytes-total,limit-bytes-in,limit-bytes-out,comment",
    ),
    read("ip/hotspot/active?.proplist=user,uptime,bytes-in,bytes-out"),
  ]);
  const hash = (data) =>
    require("node:crypto")
      .createHash("sha256")
      .update(JSON.stringify(data))
      .digest("hex");
  const label = (name) => "User " + hash(name).slice(0, 10);
  const bytes = (u) =>
    Number(u["bytes-in"] ?? NaN) + Number(u["bytes-out"] ?? NaN);
  const counts = new Map();
  const sessions = active.map((a) => {
    counts.set(a.user, (counts.get(a.user) || 0) + 1);
    return { label: label(a.user), uptime: a.uptime, bytes: bytes(a) };
  });
  const members = users
    .filter(
      (u) =>
        u.dynamic !== "true" &&
        u.name &&
        /^\*[0-9a-f]+$/i.test(u[".id"]) &&
        ["true", "false"].includes(u.disabled),
    )
    .map((u) => {
      const id = u[".id"],
        cap = Number(u["limit-bytes-total"] || 0),
        limit = u["limit-uptime"] || "0s";
      const m = /^TC9:([a-f0-9-]{36}):(\d{1,3}):(\d{1,8})$/.exec(
        u.comment || "",
      );
      const voucher = m
        ? { batch: m[1], index: +m[2], cents: +m[3] }
        : undefined;
      const expired = quota(u.uptime, limit, bytes(u), cap);
      const directional = ["in", "out"].some(
        (d) =>
          Number(u["limit-bytes-" + d]) > 0 &&
          Number(u["bytes-" + d]) >= Number(u["limit-bytes-" + d]),
      );
      return {
        id,
        label: label(u.name),
        profile: u.profile,
        disabled: u.disabled === "true",
        active: counts.get(u.name) || 0,
        uptime: u.uptime,
        limit,
        bytes: bytes(u),
        cap,
        expired: directional || expired,
        voucher,
        stamp: hash([
          id,
          u.name,
          u.profile,
          u.disabled,
          u.comment,
          cap,
          limit,
          u["limit-bytes-in"],
          u["limit-bytes-out"],
        ]),
      };
    });
  return {
    version: r[0].version,
    identity: n[0].name,
    today: clock[0].date,
    profiles: profiles.map((p) => p.name),
    members,
    sessions,
  };
}
module.exports.registry = registry;
