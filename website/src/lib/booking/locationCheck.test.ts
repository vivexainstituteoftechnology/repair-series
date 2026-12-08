import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_JOB_START_RADIUS_METERS,
  resolveBookingDestinationCoords,
  validatePartnerStartProximity,
} from "./locationCheck";
import { techBodyLocalized, techTitleLocalized } from "../notifications/copy";

describe("Partner 500m GPS job-start enforcement", () => {
  const techCaller = { uid: "tech-1", role: "technician" as const };
  const adminCaller = { uid: "admin-1", role: "admin" as const };
  const sampleBooking = {
    address: {
      lat: 28.4595,
      lng: 77.0266,
    },
  };

  it("allows partner start when GPS distance is within 500m", () => {
    // ~220m north of 28.4595, 77.0266
    const res = validatePartnerStartProximity({
      caller: techCaller,
      booking: sampleBooking,
      partnerLat: 28.4615,
      partnerLng: 77.0266,
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.ok((res.distanceMeters ?? 999) <= MAX_JOB_START_RADIUS_METERS);
    }
  });

  it("blocks booking start with 403 OUTSIDE_START_RADIUS when distance exceeds 500m", () => {
    // ~1.1km away
    const res = validatePartnerStartProximity({
      caller: techCaller,
      booking: sampleBooking,
      partnerLat: 28.4695,
      partnerLng: 77.0266,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 403);
      assert.equal(res.code, "OUTSIDE_START_RADIUS");
      assert.ok((res.distanceMeters ?? 0) > 500);
    }
  });

  it("rejects partner start when GPS coordinates are omitted", () => {
    const res = validatePartnerStartProximity({
      caller: techCaller,
      booking: sampleBooking,
      partnerLat: undefined,
      partnerLng: undefined,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 400);
      assert.equal(res.code, "GPS_LOCATION_REQUIRED");
    }
  });

  it("resolves coordinates from nested address.latitude/longitude as well", () => {
    const coords = resolveBookingDestinationCoords({
      address: { latitude: 28.5, longitude: 77.1 },
    });
    assert.deepEqual(coords, { lat: 28.5, lng: 77.1 });
  });

  it("exempts admin callers and localizes partner push notifications", () => {
    const adminRes = validatePartnerStartProximity({
      caller: adminCaller,
      booking: sampleBooking,
    });
    assert.equal(adminRes.ok, true);
    assert.equal(techTitleLocalized("hi", true), "नई बुकिंग");
    assert.ok(techBodyLocalized("hinglish", "booking_assigned", "AC Repair", "RS-101").includes("Nayi booking"));
  });
});
