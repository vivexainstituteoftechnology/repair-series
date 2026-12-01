"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2, MapPin, Navigation } from "lucide-react";
import { Container } from "@/components/container";
import { MapPinPicker } from "@/components/map-pin-picker";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCart } from "@/context/cart-context";
import {
  EMPTY_ADDRESS_FORM,
  buildFullAddress,
  validateAddressForm,
  type AddressForm,
} from "@/lib/booking/address";
import { createCustomerBooking } from "@/lib/booking/create-booking";
import { getAuthClient } from "@/lib/firebase/auth";
import { requireOnlineForBooking } from "@/lib/network/online-check";
import { groupCartForCheckout } from "@/lib/cart/checkout-groups";
import { buildLocalCheckoutQuote, calculateBookingCharges } from "@/lib/pricing";
import type { CartItem } from "@/lib/cart/storage";
import {
  formatDateKeyLabel,
  getDateOptions,
  type BookingSlotDef,
} from "@/lib/booking/slots";
import { useRealtimeAvailableSlots } from "@/hooks/use-realtime-available-slots";
import { loadTechnicians } from "@/lib/booking/slot-availability";
import type { ServiceDoc, TechnicianDoc } from "@/lib/booking/types";
import {
  calculateDiscount,
  validateCoupon,
  type CouponResult,
} from "@/lib/coupons/validate";
import { geocodeAddressString, reverseGeocode } from "@/lib/geocode";
import { getDb } from "@/lib/firebase/firestore";
import { loadService } from "@/lib/services/helpers";
import { SkeletonCheckoutSummary } from "@/components/ui/skeleton";
import {
  BookingSuccessModal,
  type BookingSuccessData,
} from "@/components/booking/booking-success-modal";

export function CartCheckoutClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, customer, loading: authLoading } = useAuth();
  const { items, clearCart } = useCart();
  const db = useMemo(() => getDb(), []);

  useEffect(() => {
    const bookingId = searchParams?.get("bookingId");
    const pay = searchParams?.get("pay");
    if (bookingId) {
      router.replace(`/dashboard/bookings/${encodeURIComponent(bookingId)}${pay ? `?pay=${encodeURIComponent(pay)}` : ""}`);
    }
  }, [searchParams, router]);

  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [address, setAddress] = useState<AddressForm>({ ...EMPTY_ADDRESS_FORM });
  const [locating, setLocating] = useState(false);
  const [dateKey, setDateKey] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<BookingSlotDef | null>(null);
  const [technicians, setTechnicians] = useState<TechnicianDoc[]>([]);
  const [servicesById, setServicesById] = useState<Record<string, ServiceDoc>>({});
  const [promoCode, setPromoCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<CouponResult | null>(null);
  const [promoError, setPromoError] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentPreference, setPaymentPreference] = useState<"PAY_NOW" | "PAY_LATER">("PAY_LATER");
  const [successData, setSuccessData] = useState<BookingSuccessData | null>(null);

  const pricingItems = useMemo(
    () =>
      items.map((i: CartItem) => ({
        lineId: i.lineId,
        serviceId: i.serviceId,
        variationId: i.variationId,
        categoryId: i.categoryId,
        unitPrice: i.price,
        quantity: i.quantity,
      })),
    [items],
  );
  const charges = useMemo(
    () => calculateBookingCharges(pricingItems),
    [pricingItems],
  );
  const discountAmountPreview = useMemo(
    () =>
      calculateDiscount(charges.serviceSubtotal + charges.convenienceFee, appliedCoupon),
    [charges.serviceSubtotal, charges.convenienceFee, appliedCoupon],
  );
  const quote = useMemo(
    () =>
      items.length
        ? buildLocalCheckoutQuote({
            items: pricingItems,
            discountAmount: discountAmountPreview,
          })
        : null,
    [items.length, pricingItems, discountAmountPreview],
  );
  const orderSubtotal = charges.serviceSubtotal + charges.convenienceFee;
  const discountAmount = quote?.cart.discount ?? discountAmountPreview;

  const groups = useMemo(
    () => groupCartForCheckout(items, technicians),
    [items, technicians],
  );

  const primaryService = useMemo(() => {
    const first = items[0];
    if (!first) return null;
    return servicesById[first.serviceId] || null;
  }, [items, servicesById]);

  const dateOptions = useMemo(() => getDateOptions(), []);
  const effectiveDate = dateKey || dateOptions[0]?.key || "";

  const { availableSlots, loading: slotsLoading } = useRealtimeAvailableSlots({
    service: primaryService,
    dateKey: effectiveDate,
    lat: address.lat,
    lng: address.lng,
    enabled: step >= 1 && Boolean(primaryService),
  });

  useEffect(() => {
    if (!db || items.length === 0) return;
    let cancelled = false;
    void (async () => {
      const techs = await loadTechnicians(db);
      if (!cancelled) setTechnicians(techs);
      const map: Record<string, ServiceDoc> = {};
      for (const item of items) {
        if (map[item.serviceId]) continue;
        const s = await loadService(db, item.serviceId);
        if (s) map[item.serviceId] = s;
      }
      if (!cancelled) setServicesById(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [db, items]);

  const fetchCurrentLocation = async () => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported.");
      return;
    }
    setLocating(true);
    setError(null);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 15000,
        });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const rev = await reverseGeocode(lat, lng);
      setAddress((f) => ({
        ...f,
        lat,
        lng,
        city: rev?.city || f.city,
        state: rev?.state || f.state,
        pincode: rev?.pincode || f.pincode,
        area: rev?.area || f.area,
        fullAddress: rev?.fullAddress || f.fullAddress,
      }));
    } catch {
      setError("Could not read location. Allow permission and try again.");
    } finally {
      setLocating(false);
    }
  };

  const applyPromo = async () => {
    if (!db) return;
    setPromoLoading(true);
    setPromoError("");
    try {
      const result = await validateCoupon(db, promoCode, orderSubtotal);
      if (!result.valid) {
        setAppliedCoupon(null);
        setPromoError(result.message);
        return;
      }
      setAppliedCoupon(result);
    } catch (e) {
      setAppliedCoupon(null);
      setPromoError(e instanceof Error ? e.message : "Could not apply promo.");
    } finally {
      setPromoLoading(false);
    }
  };

  const goSchedule = async () => {
    setError(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(e instanceof Error ? e.message : "You're currently offline. Please connect to the internet to confirm your booking.");
      return;
    }
    let next = { ...address };
    if (next.lat == null || next.lng == null) {
      const geo = await geocodeAddressString(buildFullAddress(next));
      if (!geo) {
        setError("Set a map pin or use current location.");
        return;
      }
      next = { ...next, lat: geo.lat, lng: geo.lng };
      setAddress(next);
    }
    const validation = validateAddressForm(next);
    if (validation) {
      setError(validation);
      return;
    }
    setDateKey(dateOptions[0]?.key || "");
    setSelectedSlot(null);
    setStep(1);
  };

  const onConfirm = async () => {
    setError(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(e instanceof Error ? e.message : "You're currently offline. Please connect to the internet to confirm your booking.");
      return;
    }
    const liveUser = getAuthClient()?.currentUser;
    if (!db || !user || !liveUser || liveUser.uid !== user.uid || !selectedSlot || items.length === 0) {
      if (!user || !liveUser) {
        setError("Sign in required to confirm this booking.");
      }
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const customerName =
        String(customer?.name || user.displayName || "").trim() || "Customer";
      const customerPhone = String(customer?.phone || "").trim();
      if (!customerPhone) {
        throw new Error("Add a phone number in your profile before booking.");
      }

      const slot = selectedSlot;
      if (!slot) throw new Error("Select a time slot.");

      const createdIds: string[] = [];
      const createdResults: any[] = [];
      let sharedTechId = "";
      const freshQuote = quote;
      if (!freshQuote) throw new Error("Could not confirm the booking amount.");
      const couponLineId = freshQuote.lines[0]?.lineId;

      for (const group of groups) {
        let groupTech = group.sharedTechnicianPossible ? sharedTechId : "";
        for (let i = 0; i < group.items.length; i++) {
          const line = group.items[i];
          const service = servicesById[line.serviceId];
          if (!service) throw new Error(`Service unavailable: ${line.name}`);
          const quoteLine = freshQuote.lines.find((l) => l.lineId === line.lineId);
          if (!quoteLine) throw new Error(`Could not price ${line.name}. Please retry.`);

          const result = await createCustomerBooking(db, {
            customerId: user.uid,
            customerName,
            customerPhone,
            customerEmail: customer?.email ?? user.email ?? undefined,
            service,
            draft: {
              serviceId: service.id,
              variationId: line.variationId,
              address,
              dateKey: effectiveDate,
              slotId: slot.id,
              slotIndex: slot.slotIndex,
              scheduledSlotLabel: slot.label,
            },
            promoCode:
              line.lineId === couponLineId && appliedCoupon?.valid
                ? appliedCoupon.code
                : undefined,
            quoteLine,
            quantity: line.quantity,
            preferredTechnicianId: groupTech || undefined,
            paymentPreference,
          });

          createdIds.push(result.bookingId);
          createdResults.push(result);
          if (result.technicianId) {
            groupTech = result.technicianId;
            if (group.sharedTechnicianPossible) {
              sharedTechId = result.technicianId;
            }
          }
        }
      }

      clearCart();
      if (createdResults.length > 0) {
        const first = createdResults[0];
        setSuccessData({
          bookingId: first.bookingId,
          bookingCode: first.bookingCode,
          serviceName:
            createdResults.length > 1
              ? `${first.serviceName} + ${createdResults.length - 1} more`
              : first.serviceName,
          scheduledDate: first.scheduledDate,
          scheduledTime: first.scheduledTime,
          totalAmount: createdResults.reduce(
            (sum, r) => sum + (Number(r.totalAmount) || 0),
            0
          ),
        });
      } else if (createdIds.length === 1) {
        router.replace(`/dashboard/bookings/${createdIds[0]}`);
      } else {
        router.replace("/dashboard/bookings");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <Container className="py-10 max-w-3xl">
        <SkeletonCheckoutSummary />
      </Container>
    );
  }

  if (!user) {
    return (
      <Container className="py-16 text-center">
        <p className="font-medium">Sign in to checkout.</p>
        <Link href="/auth" className="mt-4 inline-block font-semibold text-[#C86A37] hover:text-[#A85028] underline">
          Login
        </Link>
      </Container>
    );
  }

  if (items.length === 0 && !successData) {
    return (
      <Container className="py-16 text-center">
        <p className="font-medium">Your cart is empty.</p>
        <Link href="/services" className="mt-4 inline-block font-semibold text-[#C86A37] hover:text-[#A85028] underline">
          Browse services
        </Link>
      </Container>
    );
  }

  return (
    <div className="bg-[#F8F6F4] py-6 md:py-10">
      <Container className="max-w-3xl">
        <Link
          href="/cart"
          className="mb-4 hidden items-center text-sm font-semibold text-[#64748b] md:inline-flex"
        >
          <ArrowLeft className="mr-2 size-4" /> Back to cart
        </Link>
        <h1 className="text-2xl font-extrabold text-[#0a0f1c]">Checkout</h1>
        <p className="mt-1 text-sm text-[#64748b]">
          {groups.length > 1
            ? `${groups.length} separate bookings (different service categories).`
            : "All cart items will be booked together when possible."}
        </p>

        {/* Visual App-Like Stepper */}
        <div className="mt-5 grid grid-cols-3 gap-2">
          {[
            { num: 0, label: "Address" },
            { num: 1, label: "Schedule" },
            { num: 2, label: "Confirm & Pay" },
          ].map((s) => {
            const isCompleted = step > s.num;
            const isCurrent = step === s.num;
            return (
              <button
                key={s.num}
                type="button"
                disabled={step < s.num}
                onClick={() => {
                  if (s.num === 0) setStep(0);
                  if (s.num === 1 && address.street) setStep(1);
                }}
                className={`flex h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all active:scale-95 ${
                  isCurrent
                    ? "bg-[#C86A37] text-white shadow-xs"
                    : isCompleted
                    ? "bg-[#FFF7ED] text-[#C86A37] hover:bg-[#FFEDD5]"
                    : "bg-gray-100 text-[#94a3b8]"
                }`}
              >
                <span className="flex size-4 items-center justify-center rounded-full text-[10px]">
                  {isCompleted ? "✓" : s.num + 1}
                </span>
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="mt-6 rounded-2xl border bg-white p-6 shadow-xs">
          {step === 0 ? (
            <div className="space-y-4">
              <h2 className="text-lg font-bold">Service address</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void fetchCurrentLocation()}
                  disabled={locating}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#C86A37]/40 px-4 text-sm font-bold text-[#C86A37] hover:bg-[#FFF7ED] transition"
                >
                  {locating ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Navigation className="size-4" />
                  )}
                  Use current location
                </button>
              </div>
              <MapPinPicker
                lat={address.lat}
                lng={address.lng}
                onChange={(lat, lng) => setAddress((a) => ({ ...a, lat, lng }))}
                onAddressPopulate={(details) => {
                  setAddress((a) => ({
                    ...a,
                    lat: details.lat,
                    lng: details.lng,
                    street: details.street || a.street,
                    area: details.area || a.area,
                    city: details.city || a.city,
                    state: details.state || a.state,
                    pincode: details.pincode || a.pincode,
                    fullAddress: details.fullAddress || a.fullAddress,
                  }));
                }}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["houseNumber", "House / Flat"],
                    ["floor", "Floor"],
                    ["street", "Street"],
                    ["landmark", "Landmark"],
                    ["area", "Area"],
                    ["city", "City"],
                    ["state", "State"],
                    ["pincode", "Pincode"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block text-xs font-medium text-[#64748b]">
                    {label}
                    <input
                      value={address[key]}
                      onChange={(e) =>
                        setAddress((a) => ({ ...a, [key]: e.target.value }))
                      }
                      className="mt-1 h-11 w-full rounded-xl border px-3 text-sm focus:outline-[#C86A37]"
                    />
                  </label>
                ))}
              </div>
              <Button
                className="rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] text-white hover:opacity-95"
                onClick={() => void goSchedule()}
              >
                <MapPin className="mr-2 size-4" /> Continue to schedule
              </Button>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <h2 className="text-lg font-bold">Date & time</h2>
              <div className="flex flex-wrap gap-2">
                {dateOptions.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => {
                      setDateKey(d.key);
                      setSelectedSlot(null);
                    }}
                    className={[
                      "rounded-xl border px-3.5 py-2 text-xs font-bold transition",
                      effectiveDate === d.key
                        ? "border-[#C86A37] bg-[#FFF7ED] text-[#C86A37] shadow-xs"
                        : "border-gray-200 hover:border-gray-300",
                    ].join(" ")}
                  >
                    {formatDateKeyLabel(d.key)}
                  </button>
                ))}
              </div>
              {slotsLoading ? (
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-9 w-24 rounded-xl bg-slate-200/80 animate-shimmer" />
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {availableSlots.map((s) => (
                    <button
                      key={s.id || String(s.slotIndex)}
                      type="button"
                      onClick={() => setSelectedSlot(s)}
                      className={[
                        "rounded-xl border px-3.5 py-2 text-xs font-bold transition",
                        selectedSlot?.slotIndex === s.slotIndex
                          ? "border-[#C86A37] bg-[#FFF7ED] text-[#C86A37] shadow-xs"
                          : "border-gray-200 hover:border-gray-300",
                      ].join(" ")}
                    >
                      {s.label}
                    </button>
                  ))}
                  {!availableSlots.length ? (
                    <p className="text-sm text-[#64748b]">No slots for this day.</p>
                  ) : null}
                </div>
              )}
              <div className="flex gap-2">
                <Button variant="outline" className="rounded-xl" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button
                  className="rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] text-white hover:opacity-95"
                  disabled={!selectedSlot}
                  onClick={() => setStep(2)}
                >
                  Review order
                </Button>
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <h2 className="text-lg font-bold">Review & promo</h2>
              <ul className="space-y-2 text-sm">
                {items.map((item) => (
                  <li key={item.lineId} className="flex justify-between gap-3">
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <span className="font-semibold">
                      ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                    </span>
                  </li>
                ))}
              </ul>
              {groups.length > 1 ? (
                <p className="rounded-xl bg-orange-50 px-3 py-2 text-xs text-[#9a3412]">
                  Categories need different partners — we will create {groups.length} bookings.
                </p>
              ) : null}
              <div className="flex gap-2">
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="Promo code"
                  className="h-11 flex-1 rounded-xl border px-3 text-sm uppercase font-semibold focus:outline-[#C86A37]"
                />
                <Button
                  variant="outline"
                  className="rounded-xl"
                  disabled={promoLoading}
                  onClick={() => void applyPromo()}
                >
                  {promoLoading ? <Loader2 className="size-4 animate-spin" /> : "Apply"}
                </Button>
              </div>
              {promoError ? <p className="text-xs text-red-600">{promoError}</p> : null}
              {appliedCoupon?.valid ? (
                <p className="text-xs text-green-700">{appliedCoupon.message}</p>
              ) : null}
              <dl className="space-y-2 border-t pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#64748b]">Service charge</dt>
                  <dd>₹{charges.serviceSubtotal.toLocaleString("en-IN")}</dd>
                </div>
                {charges.convenienceFee > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-[#64748b]">Convenience fee</dt>
                    <dd>₹{charges.convenienceFee.toLocaleString("en-IN")}</dd>
                  </div>
                ) : null}
                {charges.visitingCharge > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-[#64748b]">Visiting charge</dt>
                    <dd>₹{charges.visitingCharge.toLocaleString("en-IN")}</dd>
                  </div>
                ) : null}
                {charges.gstAmount > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-[#64748b]">GST</dt>
                    <dd>₹{charges.gstAmount.toLocaleString("en-IN")}</dd>
                  </div>
                ) : null}
                {discountAmount > 0 ? (
                  <div className="flex justify-between text-green-700">
                    <dt>Discount</dt>
                    <dd>-₹{discountAmount.toLocaleString("en-IN")}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between text-base font-bold">
                  <dt>Total</dt>
                  <dd className="text-[#C86A37]">
                    ₹{(quote?.cart.customerTotal ?? charges.customerTotal).toLocaleString("en-IN")}
                  </dd>
                </div>
              </dl>
              <div className="grid gap-2.5 text-sm">
                <p className="font-semibold text-[#0a0f1c]">Payment preference</p>
                <label className={`flex items-center gap-3 rounded-2xl border p-3.5 cursor-pointer transition-all active:scale-[0.99] ${
                  paymentPreference === "PAY_LATER" ? "border-[#C86A37] bg-[#FFF7ED]/50 ring-1 ring-[#C86A37]" : "border-gray-200 bg-white"
                }`}>
                  <input
                    type="radio"
                    name="cartPaymentPreference"
                    className="size-4 text-[#C86A37] focus:ring-[#C86A37]"
                    checked={paymentPreference === "PAY_LATER"}
                    onChange={() => setPaymentPreference("PAY_LATER")}
                  />
                  <div className="flex-1">
                    <span className="font-bold text-[#0a0f1c]">Pay After Service (Cash / UPI)</span>
                    <p className="text-xs text-[#64748b]">Pay technician directly after service is completed to satisfaction.</p>
                  </div>
                </label>
                <label className={`flex items-center gap-3 rounded-2xl border p-3.5 cursor-pointer transition-all active:scale-[0.99] ${
                  paymentPreference === "PAY_NOW" ? "border-[#C86A37] bg-[#FFF7ED]/50 ring-1 ring-[#C86A37]" : "border-gray-200 bg-white"
                }`}>
                  <input
                    type="radio"
                    name="cartPaymentPreference"
                    className="size-4 text-[#C86A37] focus:ring-[#C86A37]"
                    checked={paymentPreference === "PAY_NOW"}
                    onChange={() => setPaymentPreference("PAY_NOW")}
                  />
                  <div className="flex-1">
                    <span className="font-bold text-[#0a0f1c]">Pay Online Now</span>
                    <p className="text-xs text-[#64748b]">Pre-pay securely via UPI, Card, or Net Banking.</p>
                  </div>
                </label>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="rounded-xl" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button
                  className="rounded-xl bg-gradient-to-r from-[#C86A37] to-[#A85028] text-white hover:opacity-95"
                  disabled={submitting}
                  onClick={() => void onConfirm()}
                >
                  {submitting ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : null}
                  Confirm {groups.length > 1 ? `${groups.length} bookings` : "booking"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </Container>

      {successData && (
        <BookingSuccessModal
          data={successData}
          onClose={() => {
            router.replace(`/dashboard/bookings/${successData.bookingId}`);
          }}
        />
      )}
    </div>
  );
}
