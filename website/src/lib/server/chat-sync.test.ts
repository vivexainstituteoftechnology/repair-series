import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signChatSsoAssertion, syncChatBookingAssignment } from "./chat-sync";

describe("chat SSO bridge & non-blocking assignment sync", () => {
  it("creates HMAC-signed base64url assertions when secret is set", () => {
    const prev = process.env.CHAT_INTEGRATION_SECRET;
    process.env.CHAT_INTEGRATION_SECRET = "unit-test-chat-secret-123456";
    try {
      const token = signChatSsoAssertion({
        uid: "cust_1",
        role: "customer",
        name: "Asha",
        iat: 1000,
        exp: 1300,
      });
      const parts = token.split(".");
      assert.equal(parts.length, 2);
      const decoded = JSON.parse(Buffer.from(parts[0]!, "base64url").toString("utf8"));
      assert.equal(decoded.uid, "cust_1");
      assert.equal(decoded.role, "customer");
    } finally {
      if (prev === undefined) delete process.env.CHAT_INTEGRATION_SECRET;
      else process.env.CHAT_INTEGRATION_SECRET = prev;
    }
  });

  it("no-ops safely without throwing when CHAT_API_URL is unconfigured", async () => {
    const prevUrl = process.env.CHAT_API_URL;
    const prevPub = process.env.NEXT_PUBLIC_CHAT_API_URL;
    delete process.env.CHAT_API_URL;
    delete process.env.NEXT_PUBLIC_CHAT_API_URL;
    try {
      const res = await syncChatBookingAssignment({
        bookingId: "bk_1",
        customerId: "cust_1",
        partnerId: "tech_1",
      });
      assert.deepEqual(res, { synced: false });
    } finally {
      if (prevUrl !== undefined) process.env.CHAT_API_URL = prevUrl;
      if (prevPub !== undefined) process.env.NEXT_PUBLIC_CHAT_API_URL = prevPub;
    }
  });
});
