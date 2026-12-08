/**
 * Authoritative service & cart booking duration parsing and calculation.
 * Aligns 30 / 60 / 90+ minute slot generation between Website, User App, and Partner App.
 */

export function parseDurationMinutes(raw: unknown, fallback = 60): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return fallback;
    return Math.max(15, Math.min(480, Math.round(raw)));
  }
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text) return fallback;

  const numOnly = Number(text);
  if (Number.isFinite(numOnly) && numOnly > 0) {
    return Math.max(15, Math.min(480, Math.round(numOnly)));
  }

  // Handle patterns like "1 hr 30 min", "1.5 hours", "90 mins", "45 minutes"
  const hrMatch = /([0-9]+(?:\.[0-9]+)?)\s*(?:hr|hrs|hour|hours|h)\b/.exec(text);
  const minMatch = /([0-9]+(?:\.[0-9]+)?)\s*(?:min|mins|minute|minutes|m)\b/.exec(text);

  let total = 0;
  if (hrMatch) {
    total += Math.round(Number(hrMatch[1]) * 60);
  }
  if (minMatch) {
    total += Math.round(Number(minMatch[1]));
  }
  if (total > 0) {
    return Math.max(15, Math.min(480, total));
  }

  const firstNum = /([0-9]+(?:\.[0-9]+)?)/.exec(text);
  if (firstNum) {
    const val = Number(firstNum[1]);
    if (Number.isFinite(val) && val > 0) {
      return Math.max(15, Math.min(480, Math.round(val)));
    }
  }

  return fallback;
}

export type DurationLineInput = {
  durationMinutes?: number;
  quantity?: number;
  categoryId?: string;
  serviceId?: string;
};

/**
 * Total booking duration in minutes across one or more service lines.
 * - Single service with quantity > 1 adds per-unit setup + sequential execution cleanly
 *   (or sum of minutes clamped to a max working-day window).
 * - Services across the SAME category by the same partner run sequentially (sum).
 * - Multi-category items split by group when separate partners are dispatched; within
 *   a combined group, durations add up.
 */
export function calculateGroupBookingDurationMinutes(
  lines: DurationLineInput[],
): number {
  if (!Array.isArray(lines) || lines.length === 0) return 60;
  let total = 0;
  for (const line of lines) {
    const perUnit = parseDurationMinutes(line.durationMinutes, 60);
    const qty = Math.max(1, Math.min(10, Math.round(Number(line.quantity) || 1)));
    // Additional identical units at the same visit avoid repeated travel/setup (~85% marginal time after unit 1, rounded to 15m)
    if (qty === 1) {
      total += perUnit;
    } else {
      const extraUnit = Math.max(15, Math.round((perUnit * 0.85) / 15) * 15);
      total += perUnit + (qty - 1) * extraUnit;
    }
  }
  return Math.max(15, Math.min(480, total));
}
