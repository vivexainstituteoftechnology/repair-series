import { type Firestore } from "firebase/firestore";
import type { BookingDraft, ServiceDoc } from "@/lib/booking/types";
import { getAuthClient } from "@/lib/firebase/auth";
import type { CheckoutQuoteLine } from "@/lib/pricing";
import type { PaymentPreference } from "@/lib/booking/paymentFields";

export async function createCustomerBooking(
  _db: Firestore,
  params: {
    customerId: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    service: ServiceDoc;
    draft: BookingDraft;
    notes?: string;
    revisitFromBookingId?: string;
    promoCode?: string;
    discountAmount?: number;
    preferredTechnicianId?: string;
    preferredTechnicianIds?: string[];
    quoteLine?: CheckoutQuoteLine;
    quantity?: number;
    paymentPreference?: PaymentPreference;
    cartContextLines?: Array<{
      lineId?: string;
      serviceId?: string;
      variationId?: string;
      quantity?: number;
    }>;
    targetLineId?: string;
  },
): Promise<{
  bookingId: string;
  bookingCode: string;
  status: string;
  technicianId: string | null;
  serviceName: string;
  scheduledDate: string;
  scheduledTime: string;
  totalAmount: number;
}> {
  const liveUser = getAuthClient()?.currentUser;
  if (!liveUser) {
    throw Object.assign(new Error("Sign in required"), { status: 401 });
  }
  const token = await liveUser.getIdToken();
  const res = await fetch("/api/bookings/create", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      serviceId: params.service.id,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      customerEmail: params.customerEmail,
      draft: params.draft,
      notes: params.notes,
      revisitFromBookingId: params.revisitFromBookingId,
      promoCode: params.promoCode,
      preferredTechnicianId: params.preferredTechnicianId,
      preferredTechnicianIds: params.preferredTechnicianIds,
      quantity: params.quantity,
      paymentPreference: params.paymentPreference,
      cartContextLines: params.cartContextLines,
      targetLineId: params.targetLineId ?? params.quoteLine?.lineId,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    code?: string;
    bookingId?: string;
    bookingCode?: string;
    status?: string;
    technicianId?: string | null;
    serviceName?: string;
    scheduledDate?: string;
    scheduledTime?: string;
    totalAmount?: number;
  };
  if (!res.ok || !json.bookingId) {
    throw Object.assign(new Error(json.error || "Could not create booking."), {
      status: res.status,
      code: json.code,
    });
  }
  return {
    bookingId: json.bookingId,
    bookingCode: json.bookingCode || "",
    status: json.status || "New",
    technicianId: json.technicianId ?? null,
    serviceName: json.serviceName || "",
    scheduledDate: json.scheduledDate || params.draft.dateKey,
    scheduledTime: json.scheduledTime || "",
    totalAmount: Number(json.totalAmount) || 0,
  };
}
