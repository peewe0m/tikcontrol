export type Promo = {
  title: string;
  profile: string;
  minutes: number;
  mib: number;
  cents: number;
  count: number;
};
export type Member = {
  id: string;
  label: string;
  profile: string;
  disabled: boolean;
  expired: boolean | null;
  active: number;
  uptime: string;
  limit: string;
  bytes: number;
  cap: number;
  stamp: string;
  voucher?: { batch: string; index: number; cents: number };
};
export type Registry = {
  identity: string;
  version: string;
  today: string;
  profiles: string[];
  members: Member[];
  sessions: { label: string; uptime: string; bytes: number }[];
};
export function seconds(text: string) {
  if (typeof text !== "string" || !text) return NaN;
  const parsed =
    /^(?:(\d+)w)?(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(text);
  if (!parsed) return NaN;
  return parsed
    .slice(1)
    .reduce(
      (n, x, i) => n + Number(x || 0) * [604800, 86400, 3600, 60, 1][i],
      0,
    );
}
export function quota(used: string, limit: string, bytes: number, cap: number) {
  const u = seconds(used),
    l = seconds(limit);
  if (![u, l, bytes, cap].every((v) => Number.isSafeInteger(v) && v >= 0))
    return null;
  return (l > 0 && u >= l) || (cap > 0 && bytes >= cap);
}
export function validatePromo(p: Promo, profiles: string[]) {
  if (
    !p ||
    typeof p.title !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9 _-]{0,35}$/.test(p.title) ||
    typeof p.profile !== "string" ||
    !profiles.includes(p.profile)
  )
    throw Error(
      "Choose an existing profile and a short package name using letters, numbers, spaces or hyphens.",
    );
  if (
    ![p.minutes, p.mib, p.cents, p.count].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    p.count < 1 ||
    p.count > 100 ||
    p.minutes > 525600 ||
    p.mib > 1048576 ||
    p.cents > 10000000 ||
    !(p.minutes || p.mib)
  )
    throw Error(
      "Use 1–100 vouchers with a time or data limit, up to one year, 1 TiB and ₱100,000 each.",
    );
  return {
    title: p.title,
    profile: p.profile,
    minutes: p.minutes,
    mib: p.mib,
    cents: p.cents,
    count: p.count,
  };
}
export function payment(text: string) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text))
    throw Error("Enter pesos with up to two decimal places.");
  const [whole, part = ""] = text.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
