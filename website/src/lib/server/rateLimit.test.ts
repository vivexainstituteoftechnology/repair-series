import assert from "node:assert/strict";
import test from "node:test";
import { checkRateLimit, resetRateLimitBuckets } from "./rateLimit";

test("checkRateLimit allows requests up to limit and blocks excess within window", () => {
  resetRateLimitBuckets();
  const base = 1_700_000_000_000;

  for (let i = 0; i < 3; i++) {
    const res = checkRateLimit({
      bucket: "test-bucket",
      key: "1.2.3.4",
      limit: 3,
      windowMs: 60_000,
      now: base + i * 1000,
    });
    assert.equal(res.ok, true);
    assert.equal(res.remaining, 2 - i);
  }

  const blocked = checkRateLimit({
    bucket: "test-bucket",
    key: "1.2.3.4",
    limit: 3,
    windowMs: 60_000,
    now: base + 5000,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterSec, 55);

  const partialExpiry = checkRateLimit({
    bucket: "test-bucket",
    key: "1.2.3.4",
    limit: 3,
    windowMs: 60_000,
    now: base + 61_500,
  });
  assert.equal(partialExpiry.ok, true);
  assert.equal(partialExpiry.remaining, 1);

  const afterFullWindow = checkRateLimit({
    bucket: "test-bucket",
    key: "1.2.3.4",
    limit: 3,
    windowMs: 60_000,
    now: base + 123_000,
  });
  assert.equal(afterFullWindow.ok, true);
  assert.equal(afterFullWindow.remaining, 2);
});
