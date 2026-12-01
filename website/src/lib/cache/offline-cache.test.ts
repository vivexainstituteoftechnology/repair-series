import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ALLOWED_PUBLIC_CACHE_KEYS } from "./offline-cache";
import { OFFLINE_BOOKING_ERROR } from "../network/online-check";

describe("offline public catalog cache allowlist", () => {
  it("allows only public storefront catalog keys", () => {
    for (const key of [
      "categories",
      "services",
      "serviceTypes",
      "banners",
      "homeSections",
      "faqs",
      "wallPanelProducts",
    ]) {
      assert.equal(ALLOWED_PUBLIC_CACHE_KEYS.has(key), true, `Expected ${key} allowed`);
    }
  });

  it("blocks sensitive collections, auth, KYC, OTP, and payment secrets", () => {
    for (const forbidden of [
      "otp",
      "otps",
      "tokens",
      "authToken",
      "bookings",
      "customers",
      "technicians",
      "kyc",
      "aadhaar",
      "pan",
      "bankDetails",
      "razorpaySecrets",
      "payments",
    ]) {
      assert.equal(
        ALLOWED_PUBLIC_CACHE_KEYS.has(forbidden),
        false,
        `Sensitive key ${forbidden} must never be allowlisted`,
      );
    }
  });

  it("exposes the required offline booking message", () => {
    assert.equal(
      OFFLINE_BOOKING_ERROR,
      "You're currently offline. Please connect to the internet to confirm your booking.",
    );
  });
});
