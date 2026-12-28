import crypto from "crypto";
import { createSaltedOtpHash, verifySaltedOtpHash } from "@/lib/booking/start-otp";

export const WALL_PANEL_MAX_OTP_ATTEMPTS = 5;
export const WALL_PANEL_OTP_LOCK_MS = 10 * 60 * 1000;

export function generateWallPanelOtp(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function hashWallPanelOtp(otp: string): { salt: string; hash: string } {
  return createSaltedOtpHash(otp);
}

export function otpExpiryDate(minutes = 30): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}

export function normalizeOtpInput(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\D/g, "")
    .trim();
}

export function verifyWallPanelOtpMatch(params: {
  hash?: unknown;
  salt?: unknown;
  legacyPlain?: unknown;
  entered: unknown;
}): boolean {
  const got = normalizeOtpInput(params.entered);
  if (got.length < 4) return false;
  if (params.hash && params.salt) {
    return verifySaltedOtpHash(got, params.salt, params.hash);
  }
  const exp = String(params.legacyPlain || "").trim();
  if (!exp || exp.length !== got.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(got));
  } catch {
    return false;
  }
}

export function assertOtpValid(expected: string, entered: string, expiresAt?: Date | null): void {
  const exp = String(expected || "").trim();
  const got = normalizeOtpInput(entered);
  if (!exp) {
    throw Object.assign(new Error("OTP not issued yet"), { status: 409, code: "OTP_MISSING" });
  }
  if (expiresAt && expiresAt.getTime() < Date.now()) {
    throw Object.assign(new Error("OTP expired"), { status: 410, code: "OTP_EXPIRED" });
  }
  if (got.length < 4 || got !== exp) {
    throw Object.assign(new Error("Invalid OTP"), { status: 403, code: "INVALID_OTP" });
  }
}
