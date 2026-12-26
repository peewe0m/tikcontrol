// Optional adapter for the custom 16-field V1 state format. Never run scripts.
function salesDate(s) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    new Date(s + "T00:00:00Z").toISOString().slice(0, 10) !== s
  )
    throw Error("date");
  return s;
}
function parseState(source) {
  if (typeof source !== "string" || source.length > 400) throw Error("state");
  const fields = source.trim().split(",");
  if (fields.length !== 16 || fields[0] !== "V1") throw Error("format");
  const date = salesDate(fields[2]),
    first = salesDate(fields[15]);
  if (
    first > date ||
    fields[4] !== date.slice(0, 7) ||
    fields[5] !== date.slice(0, 4) ||
    !/^\d+$/.test(fields[3])
  )
    throw Error("period");
  const cents = (s) => {
    if (!/^\d{1,13}$/.test(s)) throw Error("amount");
    return Number(s);
  };
  return {
    date,
    first,
    lifetime: cents(fields[1]),
    amounts: fields.slice(6, 10).map(cents),
    sinceSetup: cents(fields[10]),
    unallocated: fields.slice(11, 15).map(cents),
  };
}
async function readSales(read) {
  const [clock] = await read("system/clock?.proplist=date");
  const today = salesDate(clock.date);
  const names = new Set();
  for (const { name } of await read("system/script?.proplist=name")) {
    if (
      /^JF-Sales-[a-zA-Z0-9_-]{1,64}-State-V1$/.test(name) &&
      !/^JF-Sales-Test-State-V1$/i.test(name)
    )
      names.add(name);
  }
  const devices = [];
  for (const name of names) {
    const device = name.slice("JF-Sales-".length, -"-State-V1".length);
    try {
      const rows = await read(
        "system/script?name=" +
          encodeURIComponent(name) +
          "&.proplist=name,source",
      );
      if (rows.length !== 1 || rows[0].name !== name)
        throw Error("unexpected response");
      devices.push({ device, ...parseState(rows[0].source) });
    } catch {
      devices.push({ device, unavailable: true });
    }
  }
  const [end] = await read("system/clock?.proplist=date");
  if (today !== end.date) throw Error("date changed");
  const current = devices.filter((row) => row.date === today);
  const totals =
    current.length && current.length === devices.length
      ? [0, 1, 2, 3].map((i) =>
          current.reduce((v, row) => v + BigInt(row.amounts[i]), 0n).toString(),
        )
      : null;
  return { today, devices, totals, readAt: Date.now() };
}
module.exports.readSales = readSales;
module.exports.parseState = parseState;
