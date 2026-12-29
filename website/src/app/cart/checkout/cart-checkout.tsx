"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookmarkCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  ShieldCheck,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import { Container } from "@/components/container";
import { MapPinPicker } from "@/components/map-pin-picker";
import { useAuth } from "@/hooks/use-auth";
import { useCart } from "@/context/cart-context";
import { useLocation } from "@/context/location-context";
import {
  EMPTY_ADDRESS_FORM,
  addressFormToBookingAddress,
  buildFullAddress,
  formatAddressForDisplay,
  validateAddressForm,
  type AddressForm,
} from "@/lib/booking/address";
import { createCustomerBooking } from "@/lib/booking/create-booking";
import { calculateGroupBookingDurationMinutes, parseDurationMinutes } from "@/lib/booking/duration";
import { bookingDetailHref } from "@/lib/booking/routes";
import {
  bookingAddressFromForm,
  normalizeSavedAddressList,
  savedAddressToForm,
  upsertSavedAddress,
  type SavedAddress,
} from "@/lib/booking/saved-addresses";
import {
  formatDateKeyLabel,
  formatSlotStartTime,
  getDateOptions,
  groupSlotsByTimeOfDay,
  type BookingSlotDef,
} from "@/lib/booking/slots";
import { loadTechnicians } from "@/lib/booking/slot-availability";
import type { ServiceDoc, TechnicianDoc } from "@/lib/booking/types";
import { groupCartForCheckout } from "@/lib/cart/checkout-groups";
import type { CartItem } from "@/lib/cart/storage";
import {
  calculateDiscount,
  validateCoupon,
  type CouponResult,
} from "@/lib/coupons/validate";
import { getAuthClient } from "@/lib/firebase/auth";
import { saveCustomerAddresses } from "@/lib/firebase/customer";
import { getDb } from "@/lib/firebase/firestore";
import { reverseGeocode, geocodeAddressString } from "@/lib/geocode";
import { requestDeviceGpsCoordinates } from "@/lib/location/device-gps";
import {
  isReadableLocationLabel,
  isStoredLocationFresh,
  loadStoredUserLocation,
} from "@/lib/location/user-location";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { requireOnlineForBooking } from "@/lib/network/online-check";
import {
  launchRazorpayIntentCheckout,
  loadRazorpayScript,
  prefetchBrandLogoUrl,
} from "@/lib/payments/client-checkout";
import { buildLocalCheckoutQuote, calculateBookingCharges } from "@/lib/pricing";
import { loadService } from "@/lib/services/helpers";
import { useRealtimeAvailableSlots } from "@/hooks/use-realtime-available-slots";
import { SkeletonCheckoutSummary } from "@/components/ui/skeleton";
import {
  BookingSuccessModal,
  type BookingSuccessData,
} from "@/components/booking/booking-success-modal";

type GuidedStep = "address" | "slot" | "confirm";
type AddressMode = "choose" | "current" | "saved" | "add";

export function CartCheckoutClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, customer, loading: authLoading } = useAuth();
  const { items, clearCart } = useCart();
  const { location: cachedLocation, setManualLocation } = useLocation();
  const db = useMemo(() => getDb(), []);

  useEffect(() => {
    const bookingId = searchParams?.get("bookingId");
    const pay = searchParams?.get("pay");
    if (bookingId) {
      router.replace(bookingDetailHref(bookingId, pay ? { pay } : undefined));
    }
  }, [searchParams, router]);

  const savedAddresses = useMemo(
    () => normalizeSavedAddressList(customer?.addresses),
    [customer?.addresses],
  );

  const [step, setStep] = useState<GuidedStep>("address");
  const [addressMode, setAddressMode] = useState<AddressMode>("choose");
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [address, setAddress] = useState<AddressForm>({ ...EMPTY_ADDRESS_FORM, type: "Home" });
  const [savingAddress, setSavingAddress] = useState(false);
  const [locating, setLocating] = useState(false);
  const [dateKey, setDateKey] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<BookingSlotDef | null>(null);
  const [slotRefreshToken, setSlotRefreshToken] = useState(0);

  const [technicians, setTechnicians] = useState<TechnicianDoc[]>([]);
  const [servicesById, setServicesById] = useState<Record<string, ServiceDoc>>({});
  const [promoCode, setPromoCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<CouponResult | null>(null);
  const [promoError, setPromoError] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);

  const [submittingMode, setSubmittingMode] = useState<"PAY_NOW" | "PAY_LATER" | null>(null);
  const [paymentRetryReady, setPaymentRetryReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<BookingSuccessData | null>(null);
  const [prematchedTechnicianIds, setPrematchedTechnicianIds] = useState<string[]>([]);
  const confirmLockRef = useRef(false);
  const promoRestoredRef = useRef(false);

  // Preload Razorpay Checkout script & dynamic brand logo immediately on mount
  useEffect(() => {
    void loadRazorpayScript();
    void prefetchBrandLogoUrl();
  }, []);

  const submitting = submittingMode !== null;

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
  const charges = useMemo(() => calculateBookingCharges(pricingItems), [pricingItems]);
  const discountAmountPreview = useMemo(
    () => calculateDiscount(charges.serviceSubtotal + charges.convenienceFee, appliedCoupon),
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
  const finalPayable = quote?.cart.customerTotal ?? charges.customerTotal;

  const groups = useMemo(
    () => groupCartForCheckout(items, technicians),
    [items, technicians],
  );

  const totalBookingDurationMinutes = useMemo(() => {
    const firstGroup = groups[0];
    const sourceItems = firstGroup ? firstGroup.items : items;
    const enriched = sourceItems.map((item) => ({
      durationMinutes:
        item.durationMinutes ??
        parseDurationMinutes(servicesById[item.serviceId]?.duration, 60),
      quantity: item.quantity,
      categoryId: item.categoryId,
      serviceId: item.serviceId,
    }));
    return calculateGroupBookingDurationMinutes(enriched);
  }, [groups, items, servicesById]);

  const requiredCategoryGroups = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ categoryId: string; serviceTypeId?: string; serviceCategoryId?: string }> = [];
    for (const item of items) {
      const svc = servicesById[item.serviceId];
      const cat = String(svc?.categoryId ?? svc?.category_id ?? item.categoryId ?? "").trim();
      const sType = String(svc?.serviceTypeId ?? item.serviceTypeId ?? "").trim();
      const sCat = String(svc?.serviceCategoryId ?? item.serviceCategoryId ?? "").trim();
      if (!cat) continue;
      const key = `${cat}:${sType}:${sCat}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ categoryId: cat, serviceTypeId: sType, serviceCategoryId: sCat });
    }
    return out;
  }, [items, servicesById]);

  const primaryService = useMemo(() => {
    const first = items[0];
    if (!first) return null;
    return servicesById[first.serviceId] || null;
  }, [items, servicesById]);

  const dateOptions = useMemo(() => getDateOptions(), []);
  const effectiveDate = dateKey || dateOptions[0]?.key || "";

  const {
    availableSlots,
    loading: slotsLoading,
    emptyReason,
  } = useRealtimeAvailableSlots({
    service: primaryService,
    dateKey: effectiveDate,
    lat: address.lat,
    lng: address.lng,
    enabled: step === "slot" && (Boolean(primaryService) || requiredCategoryGroups.length > 0),
    durationMinutes: totalBookingDurationMinutes,
    requiredGroups: requiredCategoryGroups,
    refreshToken: slotRefreshToken,
  });

  const slotPeriods = useMemo(
    () => groupSlotsByTimeOfDay(availableSlots),
    [availableSlots],
  );

  const effectiveSelectedSlot = useMemo(() => {
    if (!selectedSlot) return null;
    if (step === "slot" && !slotsLoading && !availableSlots.some((s) => s.id === selectedSlot.id)) {
      return null;
    }
    return selectedSlot;
  }, [selectedSlot, step, slotsLoading, availableSlots]);

  // Background read-only partner pre-match when customer picks a Date & Time Slot
  useEffect(() => {
    if (!effectiveSelectedSlot || !effectiveDate || !user || items.length === 0) {
      return;
    }
    const primaryCat = requiredCategoryGroups[0];
    if (!primaryCat?.categoryId) return;
    const ctrl = new AbortController();
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const token = await getAuthClient()?.currentUser?.getIdToken().catch(() => null);
        if (!token || cancelled) return;
        const startMin =
          effectiveSelectedSlot.startMin ??
          effectiveSelectedSlot.startHour * 60 + (effectiveSelectedSlot.startMinute ?? 0);
        const endMin = effectiveSelectedSlot.endMin ?? startMin + totalBookingDurationMinutes;
        const res = await fetch("/api/bookings/prematch-partner", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            dateKey: effectiveDate,
            startMin,
            endMin,
            durationMinutes: totalBookingDurationMinutes,
            categoryId: primaryCat.categoryId,
            serviceTypeId: primaryCat.serviceTypeId,
            serviceCategoryId: primaryCat.serviceCategoryId,
            userLat: address.lat ?? undefined,
            userLng: address.lng ?? undefined,
          }),
          signal: ctrl.signal,
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json().catch(() => ({}))) as { technicianIds?: string[] };
        if (!cancelled && Array.isArray(json.technicianIds)) {
          setPrematchedTechnicianIds(json.technicianIds);
        }
      } catch {
        /* non-fatal best-effort pre-match */
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [
    effectiveSelectedSlot,
    effectiveDate,
    user,
    items.length,
    requiredCategoryGroups,
    totalBookingDurationMinutes,
    address.lat,
    address.lng,
  ]);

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

  // Restore promo code applied on /cart
  useEffect(() => {
    if (promoRestoredRef.current || !db || orderSubtotal <= 0) return;
    promoRestoredRef.current = true;
    try {
      const raw = sessionStorage.getItem("rs_cart_promo");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { code?: string };
      const code = String(parsed?.code || "").trim();
      if (!code) return;
      void validateCoupon(db, code, orderSubtotal).then((res) => {
        if (res.valid) {
          setPromoCode(code);
          setAppliedCoupon(res);
        }
      });
    } catch {
      /* optional */
    }
  }, [db, orderSubtotal]);

  const handleSheetBack = useCallback(() => {
    if (successData) {
      router.replace(bookingDetailHref(successData.bookingId));
      return;
    }
    if (submitting) return;
    if (step === "confirm") {
      setStep("slot");
      setError(null);
      return;
    }
    if (step === "slot") {
      setStep("address");
      setError(null);
      return;
    }
    if (addressMode !== "choose") {
      setAddressMode("choose");
      setError(null);
      return;
    }
    router.back();
  }, [successData, submitting, step, addressMode, router]);

  useRegisterOverlay(items.length > 0 && !successData, handleSheetBack);

  const handleUseCurrentLocation = async () => {
    setError(null);
    const localFresh =
      (cachedLocation && isStoredLocationFresh(cachedLocation, 5 * 60 * 1000)
        ? cachedLocation
        : null) ||
      (() => {
        const stored = loadStoredUserLocation();
        return stored && isStoredLocationFresh(stored, 5 * 60 * 1000) ? stored : null;
      })();

    // Instant switch when pre-warmed local GPS fix is <= 5 minutes old AND already has a readable place name
    const localHasReadable = Boolean(
      localFresh &&
        (isReadableLocationLabel(localFresh.address) ||
          isReadableLocationLabel(localFresh.area) ||
          isReadableLocationLabel(localFresh.city) ||
          isReadableLocationLabel(localFresh.label)),
    );
    if (
      localFresh &&
      localHasReadable &&
      Number.isFinite(localFresh.lat) &&
      Number.isFinite(localFresh.lng)
    ) {
      const readableLabel =
        (isReadableLocationLabel(localFresh.address) ? localFresh.address : "") ||
        [localFresh.area, localFresh.city].filter(Boolean).join(", ") ||
        (isReadableLocationLabel(localFresh.label) ? localFresh.label : "");
      const instantAddress: AddressForm = {
        ...address,
        lat: localFresh.lat,
        lng: localFresh.lng,
        street: localFresh.street || address.street,
        area: localFresh.area || address.area,
        city: localFresh.city || address.city || "Gurugram",
        state: localFresh.state || address.state || "Haryana",
        pincode: localFresh.pincode || address.pincode || "",
        fullAddress: readableLabel,
      };
      setAddress(instantAddress);
      setAddressMode("current");
      setDateKey(dateOptions[0]?.key || "");
      setSelectedSlot(null);
      setPrematchedTechnicianIds([]);
      setStep("slot");
      return;
    }

    setLocating(true);
    try {
      await requireOnlineForBooking();
      // Reuse fresh coords if available so we only run reverseGeocode without waiting for GPS again
      const coords =
        localFresh && Number.isFinite(localFresh.lat) && Number.isFinite(localFresh.lng)
          ? { lat: localFresh.lat, lng: localFresh.lng }
          : await requestDeviceGpsCoordinates();
      const { lat, lng } = coords;
      const rev = await reverseGeocode(lat, lng).catch(() => null);
      const shortLabel = [rev?.area, rev?.city].filter(Boolean).join(", ");
      const fullAddress =
        (rev?.fullAddress && isReadableLocationLabel(rev.fullAddress)
          ? rev.fullAddress
          : "") ||
        shortLabel ||
        `GPS Pin (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      const detectedAddress: AddressForm = {
        ...address,
        lat,
        lng,
        street: rev?.street || address.street,
        area: rev?.area || address.area,
        city: rev?.city || address.city || "Gurugram",
        state: rev?.state || address.state || "Haryana",
        pincode: rev?.pincode || address.pincode || "",
        fullAddress,
      };
      if (isReadableLocationLabel(fullAddress)) {
        setManualLocation({
          lat,
          lng,
          label: shortLabel || fullAddress,
          address: fullAddress,
          street: detectedAddress.street,
          area: detectedAddress.area,
          city: detectedAddress.city,
          state: detectedAddress.state,
          pincode: detectedAddress.pincode,
          cachedAt: Date.now(),
        });
      }
      setAddress(detectedAddress);
      setAddressMode("current");
      setDateKey(dateOptions[0]?.key || "");
      setSelectedSlot(null);
      setPrematchedTechnicianIds([]);
      setStep("slot");
    } catch (err) {
      setAddressMode("current");
      setError(
        err instanceof Error
          ? `${err.message} You can enter your address manually below.`
          : "Could not detect your location. Please enter your address manually below.",
      );
    } finally {
      setLocating(false);
    }
  };

  const handleSelectSavedAddress = (saved: SavedAddress, idx: number) => {
    const id = String(saved.id || `idx_${idx}`);
    setSelectedSavedId(id);
    const converted = savedAddressToForm(saved);
    const addrType =
      saved.type === "Office" || saved.type === "Other" ? saved.type : "Home";
    setAddress({ ...converted, type: addrType });
    setError(null);
  };

  const proceedFromAddressToSlot = async (saveNewToAccount = false) => {
    setError(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "You're currently offline. Connect to internet to proceed.",
      );
      return;
    }

    let next = { ...address };
    if (next.lat == null || next.lng == null) {
      const built = buildFullAddress(next);
      if (built.length >= 6) {
        const geo = await geocodeAddressString(built).catch(() => null);
        if (geo) {
          next = { ...next, lat: geo.lat, lng: geo.lng };
          setAddress(next);
        }
      }
    }

    const validation = validateAddressForm(next, {
      requirePincode: addressMode !== "current" || next.lat == null || next.lng == null,
    });
    if (validation) {
      setError(validation);
      return;
    }

    if (saveNewToAccount && db && user) {
      setSavingAddress(true);
      try {
        const savedObj: SavedAddress = {
          ...bookingAddressFromForm(next),
          type: next.type || "Home",
        };
        const updatedList = upsertSavedAddress(savedAddresses, savedObj);
        await saveCustomerAddresses(db, user.uid, updatedList);
        setSelectedSavedId(savedObj.id || null);
      } catch (saveErr) {
        setError(saveErr instanceof Error ? saveErr.message : "Could not save address.");
        setSavingAddress(false);
        return;
      } finally {
        setSavingAddress(false);
      }
    }

    setDateKey(dateOptions[0]?.key || "");
    setSelectedSlot(null);
    setStep("slot");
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
      try {
        sessionStorage.setItem(
          "rs_cart_promo",
          JSON.stringify({ code: result.code, at: Date.now() }),
        );
      } catch {
        /* optional */
      }
    } catch (e) {
      setAppliedCoupon(null);
      setPromoError(e instanceof Error ? e.message : "Could not apply promo.");
    } finally {
      setPromoLoading(false);
    }
  };

  const handleConfirmBooking = async (preference: "PAY_NOW" | "PAY_LATER") => {
    if (confirmLockRef.current || submitting) return;
    setError(null);
    try {
      await requireOnlineForBooking();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "You're currently offline. Please connect to the internet to confirm.",
      );
      return;
    }

    const liveUser = getAuthClient()?.currentUser;
    const confirmedSlot = effectiveSelectedSlot;
    if (!db || !user || !liveUser || liveUser.uid !== user.uid || !confirmedSlot || items.length === 0) {
      if (!user || !liveUser) {
        setError("Sign in required to confirm this booking.");
      }
      return;
    }

    confirmLockRef.current = true;
    setSubmittingMode(preference);
    setError(null);

    // ── Payment-First Flow for Online (Razorpay) ──
    // Validate & create a lightweight temporary checkoutIntent + Razorpay order first.
    // NO live booking, NO busySlot lock, NO partnerAssignmentQueue, NO cart clear, NO notification until verified paid.
    if (preference === "PAY_NOW") {
      try {
        const custRec = (customer || {}) as Record<string, unknown>;
        const customerName =
          String(customer?.name || custRec.displayName || user.displayName || "").trim() || "Customer";
        const customerPhone = String(
          customer?.phone || custRec.phoneNumber || custRec.mobile || user.phoneNumber || "",
        ).trim();
        if (!customerPhone) {
          throw new Error("Add a phone number in your profile before booking.");
        }

        const token = await liveUser.getIdToken();
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 15_000);
        const initRes = await fetch("/api/checkout/init-online", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            customerName,
            customerPhone,
            customerEmail: customer?.email ?? user.email ?? undefined,
            items: items.map((item) => ({
              lineId: item.lineId,
              serviceId: item.serviceId,
              variationId: item.variationId,
              quantity: item.quantity,
            })),
            draft: {
              serviceId: items[0]!.serviceId,
              variationId: items[0]!.variationId,
              address,
              dateKey: effectiveDate,
              slotId: confirmedSlot.id,
              slotIndex: confirmedSlot.slotIndex,
              scheduledSlotLabel: confirmedSlot.label,
              scheduledStartMin: confirmedSlot.startMin,
              scheduledEndMin: confirmedSlot.endMin,
              durationMinutes: totalBookingDurationMinutes,
              reservedSlotIndices: confirmedSlot.touchedSlotIndices,
            },
            promoCode: appliedCoupon?.valid ? appliedCoupon.code : undefined,
            preferredTechnicianIds: prematchedTechnicianIds.length
              ? prematchedTechnicianIds
              : undefined,
          }),
          signal: ctrl.signal,
        }).finally(() => window.clearTimeout(timer));

        const initData = (await initRes.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          intentId?: string;
          orderId?: string;
          keyId?: string;
          amountPaise?: number;
          description?: string;
          customer?: { name?: string; contact?: string; email?: string };
        };

        if (!initRes.ok || !initData.intentId || !initData.orderId || !initData.keyId) {
          throw new Error(initData.error || "Could not start online payment.");
        }

        let paymentSettled = false;
        await launchRazorpayIntentCheckout({
          intentId: initData.intentId,
          orderId: initData.orderId,
          keyId: initData.keyId,
          amountPaise: Math.round(Number(initData.amountPaise) || finalPayable * 100),
          description: initData.description || "Repair Series Booking",
          customer: initData.customer,
          onSuccess: (result) => {
            paymentSettled = true;
            setPaymentRetryReady(false);
            clearCart();
            try {
              sessionStorage.removeItem("rs_cart_promo");
            } catch {
              /* optional */
            }
            setSuccessData({
              bookingId: result.bookingId,
              bookingCode: result.bookingCode,
              serviceName: result.serviceName,
              scheduledDate: result.scheduledDate,
              scheduledTime: result.scheduledTime,
              totalAmount: result.totalAmount,
              paymentStatusLabel: "Paid Online",
            });
            setSubmittingMode(null);
          },
          onError: (payErr) => {
            paymentSettled = true;
            confirmLockRef.current = false;
            setPaymentRetryReady(true);
            setError(
              `Payment failed: ${payErr.message} No booking was created and your cart is safe.`,
            );
            setSubmittingMode(null);
          },
          onDismiss: () => {
            if (paymentSettled) return;
            confirmLockRef.current = false;
            setPaymentRetryReady(true);
            setError(
              "Payment cancelled — no booking was created and your cart items remain intact.",
            );
            setSubmittingMode(null);
          },
        });
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not start online payment.";
        if (/no longer available|already passed/i.test(msg)) {
          setSelectedSlot(null);
          setSlotRefreshToken((t) => t + 1);
          setStep("slot");
        } else {
          setPaymentRetryReady(true);
        }
        setError(msg);
        confirmLockRef.current = false;
        setSubmittingMode(null);
        return;
      }
    }

    const createdResults: Awaited<ReturnType<typeof createCustomerBooking>>[] = [];

    try {
      const customerName =
        String(customer?.name || user.displayName || "").trim() || "Customer";
      const customerPhone = String(customer?.phone || "").trim();
      if (!customerPhone) {
        throw new Error("Add a phone number in your profile before booking.");
      }

      const freshQuote = quote;
      if (!freshQuote) throw new Error("Could not confirm the booking amount.");
      const couponLineId = freshQuote.lines[0]?.lineId;

      let sharedTechId = "";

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
              slotId: confirmedSlot.id,
              slotIndex: confirmedSlot.slotIndex,
              scheduledSlotLabel: confirmedSlot.label,
              scheduledStartMin: confirmedSlot.startMin,
              scheduledEndMin: confirmedSlot.endMin,
              durationMinutes: totalBookingDurationMinutes,
              reservedSlotIndices: confirmedSlot.touchedSlotIndices,
            },
            promoCode:
              line.lineId === couponLineId && appliedCoupon?.valid
                ? appliedCoupon.code
                : undefined,
            quoteLine,
            quantity: line.quantity,
            preferredTechnicianId: groupTech || undefined,
            preferredTechnicianIds: !groupTech && prematchedTechnicianIds.length
              ? prematchedTechnicianIds
              : undefined,
            paymentPreference: preference,
            cartContextLines: items.map((item) => ({
              lineId: item.lineId,
              serviceId: item.serviceId,
              variationId: item.variationId,
              quantity: item.quantity,
            })),
            targetLineId: line.lineId,
          });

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
      try {
        sessionStorage.removeItem("rs_cart_promo");
      } catch {
        /* optional */
      }

      const first = createdResults[0];
      if (!first) {
        router.replace("/dashboard/bookings");
        return;
      }

      const totalPaidOrDue = createdResults.reduce(
        (sum, r) => sum + (Number(r.totalAmount) || 0),
        0,
      );
      const summaryName =
        createdResults.length > 1
          ? `${first.serviceName} + ${createdResults.length - 1} more`
          : first.serviceName;

      setSuccessData({
        bookingId: first.bookingId,
        bookingCode: first.bookingCode,
        serviceName: summaryName,
        scheduledDate: first.scheduledDate,
        scheduledTime: first.scheduledTime,
        totalAmount: totalPaidOrDue,
        paymentStatusLabel: "Pay Later (Cash / UPI after service)",
      });
      setSubmittingMode(null);
    } catch (e) {
      if (createdResults.length > 0 && confirmedSlot) {
        const token = await getAuthClient()?.currentUser?.getIdToken().catch(() => null);
        if (token) {
          await Promise.all(
            createdResults.map(async (created) => {
              await fetch("/api/bookings/cancel", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${token}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  bookingId: created.bookingId,
                  rollback: true,
                }),
              }).catch(() => undefined);
            }),
          );
        }
      }
      const msg = e instanceof Error ? e.message : "Checkout failed.";
      if (/no longer available|already passed/i.test(msg)) {
        setSelectedSlot(null);
        setSlotRefreshToken((t) => t + 1);
        setStep("slot");
      }
      setError(msg);
      confirmLockRef.current = false;
      setSubmittingMode(null);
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
        <p className="font-medium">Sign in to complete your booking.</p>
        <Link
          href="/auth?return=/cart/checkout"
          className="mt-4 inline-flex h-11 items-center rounded-xl bg-[#C86A37] px-6 text-sm font-bold text-white"
        >
          Sign In
        </Link>
      </Container>
    );
  }

  if (items.length === 0 && !successData) {
    return (
      <Container className="py-16 text-center">
        <p className="font-medium">Your cart is empty.</p>
        <Link
          href="/services"
          className="mt-4 inline-flex h-11 items-center rounded-xl bg-[#C86A37] px-6 text-sm font-bold text-white"
        >
          Browse Services
        </Link>
      </Container>
    );
  }

  const bookingAddrPreview = addressFormToBookingAddress(address);
  const resolvedFullAddress = buildFullAddress(address);

  return (
    <div className="min-h-[80vh] bg-[#F8F6F4] pb-10">
      {/* Guided Modal / Bottom Sheet */}
      {!successData ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center md:p-6">
          <div
            onClick={handleSheetBack}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs animate-in fade-in duration-200 motion-reduce:animate-none"
          />

          <div className="relative z-10 flex w-full max-h-[92vh] md:max-w-xl flex-col rounded-t-[28px] md:rounded-[28px] bg-white shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-300 md:fade-in md:zoom-in-95 motion-reduce:animate-none">
            {/* Drag handle on mobile */}
            <div className="pt-2.5 pb-1 flex justify-center md:hidden shrink-0">
              <div className="w-11 h-1.5 rounded-full bg-slate-300" />
            </div>

            {/* Sheet Top Bar */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 sm:px-6 py-3.5 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleSheetBack}
                  disabled={submitting}
                  aria-label="Back"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50 active:scale-95 transition disabled:opacity-50"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#C86A37]">
                    {step === "address"
                      ? "Step 1 of 3"
                      : step === "slot"
                        ? "Step 2 of 3"
                        : "Step 3 of 3"}
                  </div>
                  <h1 className="truncate text-base sm:text-lg font-extrabold text-slate-900">
                    {step === "address"
                      ? "Choose Delivery Address"
                      : step === "slot"
                        ? "Select Date & Time Slot"
                        : "Confirm Your Booking"}
                  </h1>
                </div>
              </div>
              <Link
                href="/cart"
                aria-label="Close checkout"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 active:scale-95 transition"
              >
                <X className="size-4" />
              </Link>
            </div>

            {/* Step Progress Indicator */}
            <div className="grid grid-cols-3 gap-1.5 bg-slate-50/70 px-4 sm:px-6 py-2 shrink-0 border-b border-slate-100">
              {(
                [
                  { id: "address", label: "Address" },
                  { id: "slot", label: "Date & Slot" },
                  { id: "confirm", label: "Confirm & Pay" },
                ] as const
              ).map((item, idx) => {
                const stepOrder = { address: 0, slot: 1, confirm: 2 };
                const active = stepOrder[step] === idx;
                const done = stepOrder[step] > idx;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-bold ${
                      active
                        ? "bg-[#C86A37] text-white"
                        : done
                          ? "bg-[#FFF7ED] text-[#C86A37]"
                          : "text-slate-400"
                    }`}
                  >
                    <span>{done ? "✓" : idx + 1}.</span>
                    <span className="truncate">{item.label}</span>
                  </div>
                );
              })}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
              {error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm font-medium text-red-700">
                  {error}
                </div>
              ) : null}

              {/* ============================================= */}
              {/* STEP A: CHOOSE DELIVERY ADDRESS               */}
              {/* ============================================= */}
              {step === "address" ? (
                <div className="space-y-4">
                  {/* Option Cards */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={locating}
                      onClick={() => void handleUseCurrentLocation()}
                      className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all active:scale-[0.98] ${
                        addressMode === "current"
                          ? "border-[#C86A37] bg-[#FFF8F4] ring-2 ring-[#C86A37]/20"
                          : "border-slate-200 bg-white hover:border-[#C86A37]/50"
                      }`}
                    >
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#C86A37]">
                        {locating ? (
                          <Loader2 className="size-5 animate-spin" />
                        ) : (
                          <Navigation className="size-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900">
                          {locating ? "Detecting GPS..." : "Use Current Location"}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Auto-detect doorstep address using Google Maps
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setAddressMode("saved");
                        if (!selectedSavedId && savedAddresses[0]) {
                          handleSelectSavedAddress(savedAddresses[0], 0);
                        }
                      }}
                      className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all active:scale-[0.98] ${
                        addressMode === "saved" || addressMode === "add"
                          ? "border-[#C86A37] bg-[#FFF8F4] ring-2 ring-[#C86A37]/20"
                          : "border-slate-200 bg-white hover:border-[#C86A37]/50"
                      }`}
                    >
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <BookmarkCheck className="size-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900">
                          Use Saved Address
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {savedAddresses.length > 0
                            ? `${savedAddresses.length} saved address${savedAddresses.length > 1 ? "es" : ""} or add new`
                            : "Select or add a saved address"}
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* OPTION 1 VIEW: DETECTED CURRENT LOCATION + CONFIRM/EDIT */}
                  {addressMode === "current" ? (
                    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      {locating ? (
                        <div className="flex items-center gap-3 py-4 text-sm font-medium text-slate-600">
                          <Loader2 className="size-5 animate-spin text-[#C86A37]" />
                          <span>Fetching GPS coordinates &amp; address details...</span>
                        </div>
                      ) : address.lat != null && address.lng != null ? (
                        <>
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                              <CheckCircle2 className="size-4 text-emerald-600" />
                              <span>Detected Location</span>
                            </div>
                            <p className="mt-1 text-sm font-semibold text-slate-900">
                              {resolvedFullAddress}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {(["Home", "Office", "Other"] as const).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setAddress((a) => ({ ...a, type: t }))}
                                className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                                  (address.type || "Home") === t
                                    ? "border-[#C86A37] bg-[#C86A37] text-white"
                                    : "border-slate-200 bg-white text-slate-600"
                                }`}
                              >
                                {t}
                              </button>
                            ))}
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            {(
                              [
                                ["houseNumber", "House / Flat No."],
                                ["floor", "Floor / Block"],
                                ["street", "Street / Sector"],
                                ["landmark", "Landmark (optional)"],
                                ["city", "City"],
                                ["pincode", "Pincode"],
                              ] as const
                            ).map(([key, label]) => (
                              <label key={key} className="block text-xs font-semibold text-slate-600">
                                {label}
                                <input
                                  value={address[key]}
                                  onChange={(e) =>
                                    setAddress((a) => ({ ...a, [key]: e.target.value }))
                                  }
                                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#C86A37] focus:outline-hidden"
                                />
                              </label>
                            ))}
                          </div>

                          <MapPinPicker
                            hideDetectButton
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
                        </>
                      ) : (
                        <p className="text-xs text-slate-600">
                          Tap &ldquo;Use Current Location&rdquo; above or pick a saved address to continue.
                        </p>
                      )}
                    </div>
                  ) : null}

                  {/* OPTION 2 VIEW: SAVED ADDRESSES LIST */}
                  {addressMode === "saved" ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Saved Addresses
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setAddress({ ...EMPTY_ADDRESS_FORM, type: "Home" });
                            setAddressMode("add");
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] border border-[#C86A37]/30 px-3 py-1 text-xs font-bold text-[#C86A37] hover:bg-[#FFEDD5] transition"
                        >
                          <Plus className="size-3.5" />
                          Add New Address
                        </button>
                      </div>

                      {savedAddresses.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center">
                          <p className="text-sm font-medium text-slate-600">
                            No saved addresses yet.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setAddress({ ...EMPTY_ADDRESS_FORM, type: "Home" });
                              setAddressMode("add");
                            }}
                            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#C86A37] px-4 py-2 text-xs font-bold text-white"
                          >
                            <Plus className="size-3.5" /> Add New Address
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {savedAddresses.map((saved, idx) => {
                            const id = String(saved.id || `idx_${idx}`);
                            const selected = selectedSavedId === id;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => handleSelectSavedAddress(saved, idx)}
                                className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                                  selected
                                    ? "border-[#C86A37] bg-[#FFF8F4] ring-1 ring-[#C86A37]"
                                    : "border-slate-200 bg-white hover:border-[#C86A37]/40"
                                }`}
                              >
                                <MapPin
                                  className={`mt-0.5 size-4 shrink-0 ${
                                    selected ? "text-[#C86A37]" : "text-slate-400"
                                  }`}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                                      {saved.type || "Home"}
                                    </span>
                                    {saved.city ? (
                                      <span className="text-xs font-semibold text-slate-500">
                                        {saved.city}
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-1 text-sm font-semibold text-slate-900">
                                    {formatAddressForDisplay(saved)}
                                  </p>
                                </div>
                                <span
                                  className={`mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border ${
                                    selected
                                      ? "border-[#C86A37] bg-[#C86A37] text-white"
                                      : "border-slate-300"
                                  }`}
                                >
                                  {selected ? <Check className="size-3" strokeWidth={3} /> : null}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* ADD NEW ADDRESS SUB-FORM */}
                  {addressMode === "add" ? (
                    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">Add New Address</span>
                        <button
                          type="button"
                          onClick={() => setAddressMode("saved")}
                          className="text-xs font-bold text-[#C86A37] hover:underline"
                        >
                          Back to saved list
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {(["Home", "Office", "Other"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setAddress((a) => ({ ...a, type: t }))}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                              (address.type || "Home") === t
                                ? "border-[#C86A37] bg-[#C86A37] text-white"
                                : "border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>

                      <MapPinPicker
                        hideDetectButton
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
                            ["houseNumber", "House / Flat *"],
                            ["floor", "Floor"],
                            ["street", "Street *"],
                            ["landmark", "Landmark"],
                            ["area", "Area"],
                            ["city", "City *"],
                            ["state", "State"],
                            ["pincode", "Pincode *"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="block text-xs font-semibold text-slate-600">
                            {label}
                            <input
                              value={address[key]}
                              onChange={(e) =>
                                setAddress((a) => ({ ...a, [key]: e.target.value }))
                              }
                              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-[#C86A37] focus:outline-hidden"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* ============================================= */}
              {/* STEP B: SELECT DATE & DURATION-BASED SLOTS    */}
              {/* ============================================= */}
              {step === "slot" ? (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="size-3.5 shrink-0 text-[#C86A37]" />
                      <span className="truncate font-semibold text-slate-700">
                        {resolvedFullAddress}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep("address")}
                      className="shrink-0 font-bold text-[#C86A37] hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  {/* Top Section: 7-Day Horizontal Date Slider */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                        <CalendarDays className="size-3.5 text-[#C86A37]" />
                        Choose Date
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[11px] font-bold text-[#C86A37]">
                        <Clock className="size-3" />
                        {totalBookingDurationMinutes} min slot
                      </span>
                    </div>

                    <div className="flex gap-2.5 overflow-x-auto pb-2 scrollbar-none snap-x">
                      {dateOptions.map((d, idx) => {
                        const [y, m, day] = d.key.split("-").map(Number);
                        const dt = new Date(y!, (m || 1) - 1, day || 1);
                        const dayShort =
                          idx === 0
                            ? "Today"
                            : idx === 1
                              ? "Tom"
                              : dt.toLocaleDateString("en-US", { weekday: "short" });
                        const dayNum = dt.getDate();
                        const monthShort = dt.toLocaleDateString("en-US", { month: "short" });
                        const isSelected = effectiveDate === d.key;
                        return (
                          <button
                            key={d.key}
                            type="button"
                            onClick={() => {
                              setDateKey(d.key);
                              setSelectedSlot(null);
                              setError(null);
                            }}
                            className={`snap-start shrink-0 w-[68px] flex flex-col items-center rounded-2xl border py-2.5 px-2 transition-all active:scale-95 ${
                              isSelected
                                ? "border-[#C86A37] bg-[#C86A37] text-white shadow-sm"
                                : "border-slate-200 bg-white text-slate-800 hover:border-[#C86A37]/40"
                            }`}
                          >
                            <span
                              className={`text-[10px] font-bold uppercase ${
                                isSelected ? "text-orange-100" : "text-slate-400"
                              }`}
                            >
                              {dayShort}
                            </span>
                            <span className="mt-0.5 text-lg font-black leading-none">
                              {dayNum}
                            </span>
                            <span
                              className={`mt-0.5 text-[10px] font-semibold ${
                                isSelected ? "text-orange-100" : "text-slate-500"
                              }`}
                            >
                              {monthShort}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bottom Section: Available Rolling Slots */}
                  <div>
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Available Start Times ({formatDateKeyLabel(effectiveDate)})
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">
                        15-min intervals · {totalBookingDurationMinutes} min service
                      </span>
                    </div>

                    {slotsLoading ? (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {Array.from({ length: 8 }).map((_, i) => (
                          <div
                            key={i}
                            className="h-11 rounded-xl bg-slate-200/80 animate-shimmer"
                          />
                        ))}
                      </div>
                    ) : slotPeriods.length > 0 ? (
                      <div className="space-y-4">
                        {slotPeriods.map((period) => (
                          <div key={period.key}>
                            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              {period.label}
                            </div>
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                              {period.slots.map((slot) => {
                                const isSelected = effectiveSelectedSlot?.id === slot.id;
                                const startLabel =
                                  slot.startMin != null
                                    ? formatSlotStartTime(slot.startMin)
                                    : slot.shortLabel;
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedSlot(slot);
                                      setError(null);
                                    }}
                                    className={`flex items-center justify-center rounded-xl border px-2.5 py-2.5 text-center transition-all active:scale-95 ${
                                      isSelected
                                        ? "border-[#C86A37] bg-[#FFF7ED] text-[#C86A37] ring-2 ring-[#C86A37]/25 shadow-xs font-extrabold"
                                        : "border-slate-200 bg-white text-slate-900 hover:border-[#C86A37]/50 font-bold"
                                    }`}
                                  >
                                    <span className="text-xs tabular-nums">
                                      {startLabel}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                        {effectiveSelectedSlot ? (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C86A37]/30 bg-[#FFF7ED] px-3.5 py-2.5 text-xs">
                            <span className="font-semibold text-[#9a3412]">
                              Service Window
                            </span>
                            <span className="font-extrabold text-[#C86A37] tabular-nums">
                              {effectiveSelectedSlot.label} ({totalBookingDurationMinutes} min)
                            </span>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
                        {emptyReason || "No slots available for this day."}
                      </p>
                    )}
                  </div>
                </div>
              ) : null}

              {/* ============================================= */}
              {/* STEP C: CONFIRM YOUR BOOKING & PAYMENT        */}
              {/* ============================================= */}
              {step === "confirm" && effectiveSelectedSlot ? (
                <div className="space-y-4">
                  {/* 1. Service Details */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Service Details
                    </div>
                    <div className="space-y-3">
                      {items.map((item) => (
                        <div key={item.lineId} className="flex items-center gap-3">
                          <div className="size-12 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                            {item.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="size-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-bold text-slate-900">
                              {item.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              {item.variationTitle ? (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                                  {item.variationTitle}
                                </span>
                              ) : null}
                              <span>Qty: {item.quantity}</span>
                            </div>
                          </div>
                          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                            ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                          </div>
                        </div>
                      ))}
                    </div>
                    {groups.length > 1 ? (
                      <p className="rounded-xl bg-orange-50 px-3 py-2 text-xs text-[#9a3412]">
                        Categories require specialized partners — {groups.length} separate bookings will be created.
                      </p>
                    ) : null}
                  </div>

                  {/* 2. Address & Schedule */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Service Address
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {bookingAddrPreview.type}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-slate-800 leading-relaxed">
                        {resolvedFullAddress}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Scheduled Visit
                      </span>
                      <p className="mt-1.5 text-xs font-bold text-slate-900">
                        {formatDateKeyLabel(effectiveDate)}
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[#C86A37]">
                        {effectiveSelectedSlot.label} ({totalBookingDurationMinutes} mins)
                      </p>
                    </div>
                  </div>

                  {/* Promo Code */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                    <div className="flex items-center gap-2">
                      <Tag className="size-4 text-[#C86A37] shrink-0" />
                      <input
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                        placeholder="Promo / Coupon code"
                        className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs uppercase font-bold focus:border-[#C86A37] focus:outline-hidden"
                      />
                      <button
                        type="button"
                        disabled={promoLoading || !promoCode.trim()}
                        onClick={() => void applyPromo()}
                        className="h-9 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {promoLoading ? <Loader2 className="size-3.5 animate-spin" /> : "Apply"}
                      </button>
                    </div>
                    {promoError ? (
                      <p className="mt-1.5 text-xs text-red-600">{promoError}</p>
                    ) : null}
                    {appliedCoupon?.valid ? (
                      <p className="mt-1.5 text-xs font-semibold text-emerald-700">
                        ✓ {appliedCoupon.code}: {appliedCoupon.message}
                      </p>
                    ) : null}
                  </div>

                  {/* 3. Billing Details */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-sm">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Billing Summary
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Service subtotal</span>
                      <span className="font-semibold text-slate-900">
                        ₹{charges.serviceSubtotal.toLocaleString("en-IN")}
                      </span>
                    </div>
                    {charges.convenienceFee > 0 ? (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Platform &amp; Convenience Fee</span>
                        <span className="font-semibold text-slate-900">
                          ₹{charges.convenienceFee.toLocaleString("en-IN")}
                        </span>
                      </div>
                    ) : null}
                    {charges.visitingCharge > 0 ? (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Visiting charge</span>
                        <span className="font-semibold text-slate-900">
                          ₹{charges.visitingCharge.toLocaleString("en-IN")}
                        </span>
                      </div>
                    ) : null}
                    {charges.gstAmount > 0 ? (
                      <div className="flex justify-between">
                        <span className="text-slate-600">GST</span>
                        <span className="font-semibold text-slate-900">
                          ₹{charges.gstAmount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    ) : null}
                    {discountAmount > 0 ? (
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span>Coupon discount</span>
                        <span>-₹{discountAmount.toLocaleString("en-IN")}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-extrabold text-slate-900">
                      <span>Final Payable</span>
                      <span className="text-[#C86A37]">
                        ₹{finalPayable.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Sticky Bottom Sheet Action Footer */}
            <div className="border-t border-slate-100 bg-white px-4 sm:px-6 py-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] shrink-0">
              {step === "address" ? (
                <button
                  type="button"
                  disabled={
                    locating ||
                    savingAddress ||
                    (addressMode === "choose" && address.lat == null)
                  }
                  onClick={() => void proceedFromAddressToSlot(addressMode === "add")}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#C86A37] text-sm font-semibold text-white transition-colors hover:bg-[#9A4206] active:scale-[0.98] disabled:opacity-50"
                >
                  {savingAddress ? <Loader2 className="size-4 animate-spin" /> : null}
                  <span>
                    {addressMode === "add"
                      ? "Save Address & Select Slot"
                      : "Continue to Select Slot"}
                  </span>
                </button>
              ) : null}

              {step === "slot" ? (
                <button
                  type="button"
                  disabled={!effectiveSelectedSlot}
                  onClick={() => {
                    setError(null);
                    setStep("confirm");
                  }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#C86A37] text-sm font-semibold text-white transition-colors hover:bg-[#9A4206] active:scale-[0.98] disabled:opacity-50"
                >
                  Continue to Confirm Booking
                </button>
              ) : null}

              {step === "confirm" ? (
                <div className="space-y-2">
                  {error && paymentRetryReady ? (
                    <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {error}
                    </p>
                  ) : null}
                  {/* Primary Button FIRST: Pay & Book */}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConfirmBooking("PAY_NOW")}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#C86A37] text-sm font-semibold text-white transition-colors hover:bg-[#9A4206] active:scale-[0.98] disabled:opacity-60"
                  >
                    {submittingMode === "PAY_NOW" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CreditCard className="size-4" />
                    )}
                    <span>
                      {submittingMode === "PAY_NOW"
                        ? "Opening Razorpay..."
                        : paymentRetryReady
                          ? `Retry Payment · ₹${finalPayable.toLocaleString("en-IN")}`
                          : `Pay & Book · ₹${finalPayable.toLocaleString("en-IN")}`}
                    </span>
                  </button>

                  {/* Secondary Button BELOW: Pay Later */}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleConfirmBooking("PAY_LATER")}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900 hover:bg-slate-50 active:scale-[0.98] transition disabled:opacity-60"
                  >
                    {submittingMode === "PAY_LATER" ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Wallet className="size-4 text-slate-600" />
                    )}
                    <span>
                      {submittingMode === "PAY_LATER"
                        ? "Confirming Booking..."
                        : "Pay Later (Cash / UPI after service)"}
                    </span>
                  </button>
                  <p className="flex items-center justify-center gap-1.5 pt-0.5 text-[11px] text-slate-500">
                    <ShieldCheck className="size-3.5 text-emerald-600" />
                    Real-time slot verification · Zero hidden charges
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {successData ? (
        <BookingSuccessModal
          data={successData}
          onClose={() => {
            router.replace(bookingDetailHref(successData.bookingId));
          }}
        />
      ) : null}
    </div>
  );
}
