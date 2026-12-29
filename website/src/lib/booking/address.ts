import type { BookingAddress } from "@/lib/booking/types";

export type AddressForm = {
  houseNumber: string;
  floor: string;
  street: string;
  landmark: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  fullAddress: string;
  type?: "Home" | "Office" | "Other";
  lat: number | null;
  lng: number | null;
};

const PLACEHOLDER_ADDR_RE =
  /^(current location|select location|address|unknown|gps pin\b)/i;

function isReadableAddressText(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const t = raw.trim();
  return t.length >= 3 && !PLACEHOLDER_ADDR_RE.test(t);
}

export function formatAddressForDisplay(
  address: BookingAddress | string | Record<string, unknown> | null | undefined,
): string {
  if (address == null || address === "") return "—";
  if (typeof address === "string") {
    const t = address.trim();
    return t || "—";
  }
  if (typeof address === "object" && !Array.isArray(address)) {
    const o = address as Record<string, unknown>;
    if (isReadableAddressText(o.fullAddress)) {
      return String(o.fullAddress).trim();
    }
    if (isReadableAddressText(o.line1)) {
      const parts = [o.line1, o.line2, o.city, o.state, o.pincode]
        .filter((p) => isReadableAddressText(p))
        .map((p) => String(p).trim());
      if (parts.length) return parts.join(", ");
    }
    const parts = [
      o.houseNo,
      o.houseNumber,
      o.floor,
      o.street,
      o.area,
      o.landmark,
      o.city,
      o.state,
      o.pincode,
    ]
      .filter((p) => isReadableAddressText(p))
      .map((p) => String(p).trim());
    if (parts.length) return parts.join(", ");
    // Final fallback only if nothing structured exists
    if (typeof o.fullAddress === "string" && o.fullAddress.trim()) {
      return o.fullAddress.trim();
    }
  }
  return "—";
}

export function buildLine1(form: AddressForm): string {
  return [form.houseNumber, form.floor, form.street, form.area]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");
}

export function buildFullAddress(form: AddressForm): string {
  const prefix = [form.houseNumber.trim(), form.floor.trim()].filter(Boolean).join(", ");
  const landmarkPart = form.landmark.trim() ? `Near ${form.landmark.trim()}` : "";
  const baseFull = form.fullAddress.trim();
  if (baseFull) {
    const parts: string[] = [];
    if (prefix && !baseFull.toLowerCase().includes(prefix.toLowerCase())) {
      parts.push(prefix);
    }
    parts.push(baseFull);
    if (landmarkPart && !baseFull.toLowerCase().includes(form.landmark.trim().toLowerCase())) {
      parts.push(landmarkPart);
    }
    return parts.join(", ");
  }
  const parts = [
    buildLine1(form),
    landmarkPart,
    form.city.trim(),
    form.state.trim(),
    form.pincode.trim(),
  ].filter(Boolean);
  return parts.join(", ");
}

export function addressFormToBookingAddress(form: AddressForm): BookingAddress {
  const readableFull = isReadableAddressText(form.fullAddress)
    ? form.fullAddress.trim()
    : "";
  const line1 = buildLine1(form) || readableFull || form.city.trim() || "Address";
  return {
    type: form.type || "Home",
    line1,
    line2: form.landmark.trim(),
    city: form.city.trim(),
    state: form.state.trim(),
    pincode: form.pincode.trim(),
    lat: form.lat ?? 0,
    lng: form.lng ?? 0,
    ...(form.area.trim() ? { area: form.area.trim() } : {}),
    ...(form.street.trim() ? { street: form.street.trim() } : {}),
    ...(readableFull ? { fullAddress: readableFull } : {}),
  } as BookingAddress;
}

export function validateAddressForm(
  form: AddressForm,
  opts?: { requirePincode?: boolean },
): string | null {
  const full = buildFullAddress(form);
  if (!full || full.length < 10) return "Please enter a complete address.";
  if (!form.city.trim()) return "City is required.";
  const pin = form.pincode.trim();
  const requirePin = opts?.requirePincode !== false;
  if (requirePin) {
    if (!pin || !/^\d{6}$/.test(pin)) {
      return "Enter a valid 6-digit pincode.";
    }
  } else if (pin && !/^\d{6}$/.test(pin)) {
    return "Enter a valid 6-digit pincode.";
  }
  if (form.lat == null || form.lng == null) {
    return "Location coordinates are required. Use current location or confirm address.";
  }
  return null;
}

export const EMPTY_ADDRESS_FORM: AddressForm = {
  houseNumber: "",
  floor: "",
  street: "",
  landmark: "",
  area: "",
  city: "Gurugram",
  state: "Haryana",
  pincode: "",
  fullAddress: "",
  lat: null,
  lng: null,
};
