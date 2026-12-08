/** Booking detail route helper (User App static export uses pre-built /dashboard/bookings/active?id=...). */
export function bookingDetailHref(bookingId: string, query?: Record<string, string>): string {
  const id = String(bookingId || "").trim();
  const params = new URLSearchParams(query);
  if (id) params.set("id", id);
  const qs = params.toString();
  return `/dashboard/bookings/active${qs ? `?${qs}` : ""}`;
}
