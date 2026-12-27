import { TOTP } from "otpauth";
import { UnauthorizedException } from "@nestjs/common";
export function step(secret: string, token: unknown, timestamp = Date.now()) {
  if (
    !/^[A-Z2-7]{32,64}$/.test(secret) ||
    typeof token !== "string" ||
    !/^\d{6}$/.test(token)
  )
    throw new UnauthorizedException();
  const delta = new TOTP({ secret }).validate({ token, timestamp, window: 1 });
  if (delta === null) throw new UnauthorizedException();
  return BigInt(Math.floor(timestamp / 30000) + delta);
}
