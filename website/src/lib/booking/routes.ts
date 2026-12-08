/** Booking detail route helper (Website supports dynamic SSR paths). */
export function bookingDetailHref(bookingId: string, query?: Record<string, string>): string {
  const id = encodeURIComponent(String(bookingId || "").trim());
  const params = new URLSearchParams(query);
  const qs = params.toString();
  return `/dashboard/bookings/${id}${qs ? `?${qs}` : ""}`;
}
