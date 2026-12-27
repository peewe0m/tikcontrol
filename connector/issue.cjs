function ticketSheet(p, codes, ref) {
  return (
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>TikControl vouchers</title><style>body{font:15px system-ui;display:grid;grid-template-columns:repeat(2,1fr);gap:10px}article{border:1px dashed #5041bc;padding:16px;text-align:center;break-inside:avoid}strong{display:block;font: bold 19px monospace;margin:14px}small{display:block;color:#5146aa;margin-top:8px}</style>' +
    codes
      .map(
        (c, i) =>
          "<article>" +
          p.title +
          " · ₱" +
          (p.cents / 100).toFixed(2) +
          "<strong>" +
          c +
          "</strong>" +
          [p.minutes && p.minutes + " min", p.mib && p.mib + " MiB"]
            .filter(Boolean)
            .join(" · ") +
          "<small>" +
          ref.slice(0, 8) +
          " / " +
          (i + 1) +
          "</small></article>",
      )
      .join("")
  );
}
async function memberJob(recipe, io) {
  const { at, action } = recipe;
  const issuing = action === "issue";
  ensure(
    recipe.revision === 1 &&
      ["issue", "enable", "disable", "retire"].includes(action),
    "Unknown user action",
  );
  const fresh = async () => {
    ensure(
      Number.isSafeInteger(at) && at <= Date.now() && Date.now() - at < 600000,
      "Expired user plan.",
    );
    const data = await registry(io.read);
    ensure(
      /^7\.22\.1(?: \(stable\))?$/.test(data.version) &&
        data.identity === recipe.identity &&
        data.version === recipe.version,
      "Router mismatch.",
    );
    return data;
  };
  const batch = recipe.batch;
  ensure(
    typeof batch === "string" &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(batch),
    "Invalid batch ID.",
  );
  const menu = "ip/hotspot/user";
  const baseline = await fresh();
  const promo = issuing ? validatePromo(recipe.promo, baseline.profiles) : null;
  const desired = action !== "enable";
  let chosen = [];
  function validate(data) {
    if (issuing) {
      validatePromo(promo, data.profiles);
      ensure(
        !data.members.some((v) => v.voucher?.batch === batch),
        "Batch already exists.",
      );
      return;
    }
    ensure(
      Array.isArray(recipe.targets) &&
        recipe.targets.length > 0 &&
        recipe.targets.length <= 100 &&
        new Set(recipe.targets.map((t) => t.id)).size === recipe.targets.length,
      "Invalid targets.",
    );
    chosen = recipe.targets.map((t) => {
      const user = data.members.find(
        (m) => m.id === t.id && m.stamp === t.stamp,
      );
      ensure(
        user && user.active === 0 && user.disabled !== desired,
        "User changed or active.",
      );
      if (action === "enable")
        ensure(user.expired === false, "Quota unavailable or exhausted.");
      if (action === "retire")
        ensure(
          user.voucher && user.expired === true,
          "Only spent TikControl vouchers can be retired.",
        );
      return user;
    });
  }
  validate(baseline);
  const review = {
    batch,
    identity: baseline.identity,
    action,
    promo,
    users: chosen.map((m) => ({
      id: m.id,
      label: m.label,
      profile: m.profile,
    })),
    warning:
      "Lab only. Verify independent console access. Code-only vouchers use a blank password. Isolate the portal and review profile scripts. Partial changes require manual review.",
  };
  io.log("user-review", review);
  if (!(await io.confirm("APPLY", review))) return io.log("cancelled");
  validate(await fresh());
  await checkedBackup(io, "TikControl-" + io.id, "-before");
  validate(await fresh());
  const setDisabled = async (id, disabled) => {
    ensure(/^\*[0-9a-f]+$/i.test(id), "Bad ID");
    await io.send("PATCH", menu + "/" + id, { disabled: String(disabled) });
  };
  if (!issuing) {
    const changed = [];
    for (const m of chosen) {
      const now = (await fresh()).members.find((x) => x.id === m.id);
      ensure(
        now &&
          now.stamp === m.stamp &&
          !now.active &&
          (action !== "enable" || now.expired === false) &&
          (action !== "retire" || now.expired === true),
        "Target changed.",
      );
      io.log("changing-user", { id: m.id, disabled: desired });
      await setDisabled(m.id, desired);
      const updated = (await registry(io.read)).members.find(
        (x) => x.id === m.id,
      );
      ensure(
        updated && updated.label === m.label && updated.disabled === desired,
        "User verification failed.",
      );
      changed.push(updated);
      io.log("verified-user", { id: m.id });
    }
    if (
      !(await io.confirm("RESTORE", {
        ids: changed.map((m) => m.id),
        disabled: !desired,
      }))
    )
      return io.log("kept");
    await checkedBackup(io, "TikControl-" + io.id, "-rollback");
    for (const m of changed) {
      const current = (await registry(io.read)).members.find(
        (x) => x.id === m.id,
      );
      ensure(
        current && current.stamp === m.stamp && !current.active,
        "Reversal blocked.",
      );
      await setDisabled(m.id, !desired);
      ensure(
        (await registry(io.read)).members.some(
          (x) =>
            x.id === m.id && x.label === m.label && x.disabled === !desired,
        ),
        "Reversal verification failed.",
      );
    }
    return io.log("restored");
  }
  const used = new Set(
    (await io.read(menu + "?.proplist=name")).map((u) => u.name.toUpperCase()),
  );
  const created = [];
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const check = async (v, disabled) => {
    const rows = await io.read(
      menu +
        "/" +
        v.id +
        "?.proplist=.id,name,profile,comment,disabled,limit-uptime,limit-bytes-total,uptime,bytes-in,bytes-out",
    );
    const u = rows[0];
    ensure(
      rows.length === 1 &&
        u[".id"] === v.id &&
        u.name === v.code &&
        u.profile === promo.profile &&
        u.comment === v.marker &&
        u.disabled === String(disabled) &&
        seconds(u["limit-uptime"] || "0s") === promo.minutes * 60 &&
        Number(u["limit-bytes-total"] || 0) === promo.mib * 1048576,
      "Issued voucher differs. Inspect in WinBox.",
    );
    return u;
  };
  for (let i = 1; i <= promo.count; i++) {
    const code = Array.from(
      require("node:crypto").randomBytes(16),
      (b) => alphabet[b % 32],
    ).join("");
    ensure(!used.has(code), "Duplicate code. Review batch.");
    used.add(code);
    const marker = "TC9:" + batch + ":" + i + ":" + promo.cents;
    const row = await io.send("PUT", menu, {
      name: code,
      password: "",
      profile: promo.profile,
      disabled: "true",
      "limit-uptime": promo.minutes + "m",
      "limit-bytes-total": String(promo.mib * 1048576),
      comment: marker,
    });
    const id = row?.[".id"];
    ensure(
      typeof id === "string" && /^\*[0-9a-f]+$/i.test(id),
      "Missing voucher ID.",
    );
    const voucher = { code, id, marker };
    await check(voucher, true);
    created.push(voucher);
    io.log("staged", { index: i, id });
  }
  for (const v of created) {
    await check(v, true);
    await setDisabled(v.id, false);
    await check(v, false);
    io.log("verified-voucher", { id: v.id });
  }
  io.print(
    ticketSheet(
      promo,
      created.map((v) => v.code),
      batch,
    ),
  );
  io.log("batch-ready", { count: created.length });
  if (
    !(await io.confirm("DELETE", {
      batch,
      count: created.length,
      warning:
        "Delete these unused vouchers only if cancelling the entire batch. Press Enter to keep.",
    }))
  )
    return io.log("kept");
  await checkedBackup(io, "TikControl-" + io.id, "-rollback");
  async function unused(v) {
    const u = await check(v, false);
    ensure(
      seconds(u.uptime) === 0 &&
        Number(u["bytes-in"]) === 0 &&
        Number(u["bytes-out"]) === 0 &&
        !(await io.read("ip/hotspot/active?.proplist=user")).some(
          (a) => a.user === v.code,
        ),
      "Used or active voucher. Reversal blocked.",
    );
  }
  for (const v of created) await unused(v);
  for (const v of created) {
    await unused(v);
    await io.send("DELETE", menu + "/" + v.id);
    io.log("removed", { id: v.id });
  }
  ensure(
    !(await io.read(menu + "?.proplist=.id")).some((row) =>
      created.some((v) => v.id === row[".id"]),
    ),
    "Reversal incomplete.",
  );
  io.log("restored");
}
