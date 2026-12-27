import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";

export function gcashReady() {
  return /^sk_live_[A-Za-z0-9]+$/.test(process.env.PAYMONGO_SECRET_KEY || "");
}
// Read a merchant payment only. Never initiate a charge or trust a client status.
export async function verifyGCash(
  reference: string,
  cents: number,
  key = process.env.PAYMONGO_SECRET_KEY,
  request = fetch,
) {
  if (!key || !/^sk_live_[A-Za-z0-9]+$/.test(key))
    throw new ServiceUnavailableException();
  if (!/^pay_[a-zA-Z0-9]{8,80}$/.test(reference))
    throw new BadRequestException();
  let payment;
  try {
    const response = await request(
      "https://api.paymongo.com/v1/payments/" + reference,
      {
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: "Basic " + Buffer.from(key + ":").toString("base64"),
        },
      },
    );
    if (!response.ok) throw Error();
    payment = (await response.json()).data;
  } catch {
    throw new ServiceUnavailableException("Payment provider unavailable");
  }
  const a = payment?.attributes;
  if (
    payment?.id !== reference ||
    payment.type !== "payment" ||
    a?.status !== "paid" ||
    a.livemode !== true ||
    a.source?.type !== "gcash" ||
    a.amount !== cents ||
    a.currency !== "PHP" ||
    a.amount_refunded !== 0 ||
    a.refunded_at ||
    a.refunds?.length
  )
    throw new BadRequestException("Unverified GCash payment");
}
