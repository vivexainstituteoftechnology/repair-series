import { doc, getDoc } from "firebase/firestore";
import { db } from "../services/firebase";
import { BookingDoc } from "../types/booking";
import { normalizeNativeImageUrl } from "./imageUrl";

export interface ResolvedServicePresentation {
  displayTitle: string;
  baseServiceName: string;
  variationName: string;
  imageUrl: string | null;
}

export function extractBookingVariationName(booking: BookingDoc): string {
  const firstSelected = Array.isArray(booking.selectedVariations)
    ? booking.selectedVariations[0]
    : undefined;
  const firstService = Array.isArray(booking.services) ? booking.services[0] : undefined;
  return String(
    booking.variationName ||
      booking.serviceVariationTitle ||
      firstSelected?.title ||
      firstSelected?.name ||
      firstService?.variationName ||
      firstService?.variantTitle ||
      "",
  ).trim();
}

export function extractBookingImage(booking: BookingDoc): string | null {
  const firstSelected = Array.isArray(booking.selectedVariations)
    ? booking.selectedVariations[0]
    : undefined;
  const firstService = Array.isArray(booking.services) ? booking.services[0] : undefined;
  const candidates = [
    booking.variationImage,
    booking.serviceVariationImage,
    firstSelected?.imageUrl,
    firstSelected?.image,
    firstService?.variationImage,
    booking.serviceImage,
    booking.imageUrl,
    (booking as any).homeImage,
    (booking as any).detailImage,
    firstService?.imageUrl,
  ];
  for (const c of candidates) {
    const normalized = normalizeNativeImageUrl(c);
    if (normalized) return normalized;
  }
  return null;
}

export function resolveBookingServicePresentation(
  booking: BookingDoc,
  fetchedVariationImage?: string | null,
  fetchedServiceImage?: string | null,
): ResolvedServicePresentation {
  const baseServiceName = String(booking.serviceName || "Doorstep Service").trim();
  const variationName = extractBookingVariationName(booking);
  const alreadyHasVariation =
    Boolean(variationName) &&
    baseServiceName.toLowerCase().includes(variationName.toLowerCase());
  const displayTitle =
    variationName && !alreadyHasVariation
      ? `${baseServiceName} - ${variationName}`
      : baseServiceName;

  const directImage = extractBookingImage(booking);
  const variationCandidates = [
    booking.variationImage,
    booking.serviceVariationImage,
    booking.selectedVariations?.[0]?.imageUrl,
    booking.selectedVariations?.[0]?.image,
    fetchedVariationImage,
    directImage,
    fetchedServiceImage,
  ];
  const resolvedVarImg = variationCandidates
    .map((c) => normalizeNativeImageUrl(c))
    .find(Boolean);
  const resolvedSvcImg =
    directImage || normalizeNativeImageUrl(fetchedServiceImage) || null;
  const imageUrl = variationName ? resolvedVarImg || null : resolvedSvcImg;

  return {
    displayTitle,
    baseServiceName,
    variationName,
    imageUrl,
  };
}

export async function fetchMissingBookingImages(booking: BookingDoc): Promise<{
  variationImage: string | null;
  serviceImage: string | null;
}> {
  const variationId = String(
    booking.variationId ||
      booking.serviceVariationId ||
      booking.selectedVariations?.[0]?.variationId ||
      booking.selectedVariations?.[0]?.id ||
      "",
  ).trim();
  const variationName = extractBookingVariationName(booking).toLowerCase();
  const serviceId = String(booking.serviceId || "").trim();

  let variationImage: string | null = null;
  let serviceImage: string | null = null;

  if (variationId) {
    try {
      const vSnap = await getDoc(doc(db, "variations", variationId));
      if (vSnap.exists()) {
        const vd = vSnap.data() || {};
        const url = String(vd.imageUrl || vd.image || "").trim();
        if (/^https?:\/\//i.test(url)) variationImage = url;
      }
    } catch {
      /* ignore optional lookup */
    }
  }

  if (serviceId && (!variationImage || !booking.serviceImage)) {
    try {
      const sSnap = await getDoc(doc(db, "services", serviceId));
      if (sSnap.exists()) {
        const sd = sSnap.data() || {};
        const sUrl = String(sd.imageUrl || sd.image || "").trim();
        if (/^https?:\/\//i.test(sUrl)) serviceImage = sUrl;

        if (!variationImage && Array.isArray(sd.variations)) {
          const match = sd.variations.find((v: any) => {
            const vid = String(v?.id || v?.variationId || "").trim();
            const vTitle = String(v?.title || v?.name || "").trim().toLowerCase();
            return (variationId && vid === variationId) || (variationName && vTitle === variationName);
          });
          const vUrl = String(match?.imageUrl || match?.image || "").trim();
          if (/^https?:\/\//i.test(vUrl)) variationImage = vUrl;
        }
      }
    } catch {
      /* ignore optional lookup */
    }
  }

  return { variationImage, serviceImage };
}

export function formatBookingDateTime(booking: BookingDoc): {
  dateLabel: string;
  timeLabel: string;
  combined: string;
} {
  const dateLabel = String(
    booking.scheduledDate || booking.scheduledSlotDate || booking.date || "Today",
  ).trim();
  const timeLabel = String(
    booking.scheduledTime ||
      booking.scheduledSlotLabel ||
      booking.scheduledSlot ||
      booking.timeSlot ||
      booking.time ||
      "Standard Slot",
  ).trim();
  return {
    dateLabel,
    timeLabel,
    combined: `${dateLabel} · ${timeLabel}`,
  };
}

export function extractBookingDateKey(booking: BookingDoc): string {
  const candidates = [
    booking.scheduledSlotDate,
    (booking as any).scheduleDateKey,
    booking.scheduledDate,
    (booking as any).bookingDate,
    booking.date,
  ];
  for (const raw of candidates) {
    const s = String(raw || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const parsed = Date.parse(s);
    if (Number.isFinite(parsed)) {
      const d = new Date(parsed);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
  }
  const scheduledDateObj = (booking as any).scheduledAt?.toDate?.();
  if (scheduledDateObj instanceof Date && !Number.isNaN(scheduledDateObj.getTime())) {
    const y = scheduledDateObj.getFullYear();
    const m = String(scheduledDateObj.getMonth() + 1).padStart(2, "0");
    const day = String(scheduledDateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  const sec = Number(
    (booking as any).scheduledAt?.seconds ||
      (booking as any).scheduledAt?._seconds ||
      booking.createdAt?.seconds ||
      (booking as any).createdAt?._seconds ||
      0,
  );
  if (sec > 0) {
    const d = new Date(sec * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function extractBookingStartMinutes(booking: BookingDoc): number {
  const explicitStart = Number(booking.scheduledStartMin);
  if (Number.isFinite(explicitStart) && explicitStart >= 0 && explicitStart < 24 * 60) {
    return Math.round(explicitStart);
  }
  const raw = String(
    booking.scheduledTime ||
      booking.scheduledSlotLabel ||
      booking.scheduledSlot ||
      booking.timeSlot ||
      booking.time ||
      "",
  ).trim();
  const firstSegment = raw.split(/[–-]/)[0]?.trim() || raw;
  const trailingMeridian = /(AM|PM)\s*$/i.exec(raw)?.[1]?.toUpperCase();
  const ampmMatch = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(firstSegment);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = Number(ampmMatch[2] || 0);
    const mer = ampmMatch[3].toUpperCase();
    if (mer === "PM" && h < 12) h += 12;
    if (mer === "AM" && h === 12) h = 0;
    return h * 60 + m;
  }
  const h24 = /(\d{1,2}):(\d{2})/.exec(firstSegment);
  if (h24) {
    let h = Number(h24[1]);
    const m = Number(h24[2]);
    if (trailingMeridian) {
      if (trailingMeridian === "PM" && h < 12) h += 12;
      if (trailingMeridian === "AM" && h === 12) h = 0;
    } else if (h >= 1 && h <= 6) {
      // Service hours are 8 AM..6 PM; "1:00 - 2:00" .. "5:00 - 6:00" represent PM
      h += 12;
    }
    return h * 60 + m;
  }
  const idx = Number(booking.scheduledSlotIndex || (booking as any).scheduleSlotIndex || 0);
  if (idx >= 1 && idx <= 16) return (7 + idx) * 60;
  return 24 * 60;
}

export function formatProminentBookingTime(booking: BookingDoc): string {
  const explicitStart = Number(booking.scheduledStartMin);
  if (Number.isFinite(explicitStart) && explicitStart >= 0 && explicitStart < 24 * 60) {
    const h = Math.floor(explicitStart / 60);
    const m = String(explicitStart % 60).padStart(2, "0");
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m} ${ampm}`;
  }
  const raw = String(
    booking.scheduledTime ||
      booking.scheduledSlotLabel ||
      booking.scheduledSlot ||
      booking.timeSlot ||
      booking.time ||
      "",
  ).trim();
  if (!raw) {
    const mins = extractBookingStartMinutes(booking);
    if (mins < 24 * 60) {
      const h = Math.floor(mins / 60);
      const m = String(mins % 60).padStart(2, "0");
      const ampm = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}:${m} ${ampm}`;
    }
    return "09:00 AM";
  }
  const firstSegment = raw.split(/[–-]/)[0]?.trim() || raw;
  const trailingMeridian = /(AM|PM)\s*$/i.exec(raw)?.[1]?.toUpperCase();
  const ampmMatch = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i.exec(firstSegment);
  if (ampmMatch) {
    const h = Number(ampmMatch[1]);
    const m = String(Number(ampmMatch[2] || 0)).padStart(2, "0");
    return `${h}:${m} ${ampmMatch[3].toUpperCase()}`;
  }
  const h24 = /^(\d{1,2}):(\d{2})$/.exec(firstSegment);
  if (h24) {
    let h = Number(h24[1]);
    const m = h24[2];
    if (trailingMeridian) {
      if (trailingMeridian === "PM" && h < 12) h += 12;
      if (trailingMeridian === "AM" && h === 12) h = 0;
    } else if (h >= 1 && h <= 6) {
      h += 12;
    }
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m} ${ampm}`;
  }
  return firstSegment;
}
