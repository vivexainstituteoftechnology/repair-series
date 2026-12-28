import crypto from "crypto";

export function createSaltedOtpHash(otp: string): { salt: string; hash: string } {
  const clean = String(otp || "").replace(/\D/g, "").trim();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .createHash("sha256")
    .update(`${salt}:${clean}`)
    .digest("hex");
  return { salt, hash };
}

export function verifySaltedOtpHash(
  enteredOtp: string,
  salt: unknown,
  expectedHash: unknown,
): boolean {
  const clean = String(enteredOtp || "").replace(/\D/g, "").trim();
  const cleanSalt = String(salt || "").trim();
  const expected = String(expectedHash || "").trim();
  if (!clean || !cleanSalt || !expected) return false;
  const actual = crypto
    .createHash("sha256")
    .update(`${cleanSalt}:${clean}`)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

export function safePlainOtpEqual(expected: string, provided: string): boolean {
  if (!expected || expected.length !== provided.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  } catch {
    return false;
  }
}
