import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { auth } from "./firebase";
import { DEFAULT_API_BASE_URL } from "../config/env";

const API_URL_STORAGE_KEY = "rs_partner_api_base_url";

let runtimeBaseUrl: string | null = null;

export async function getApiBaseUrl(): Promise<string> {
  if (runtimeBaseUrl) return runtimeBaseUrl;
  try {
    const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      runtimeBaseUrl = saved.trim().replace(/\/+$/, "");
      return runtimeBaseUrl;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_API_BASE_URL;
}

export async function setApiBaseUrl(url: string): Promise<void> {
  const cleaned = url.trim().replace(/\/+$/, "");
  runtimeBaseUrl = cleaned;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, cleaned);
}

async function getAuthToken(forceRefresh = false): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const token = await user.getIdToken(forceRefresh);
    if (token) return token;
  } catch {
    /* retry forced refresh once below */
  }
  if (!forceRefresh) {
    try {
      return await user.getIdToken(true);
    } catch {
      return null;
    }
  }
  return null;
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  data?: unknown;
  requireAuth?: boolean;
  timeoutMs?: number;
}

function parseServerResponse(
  status: number,
  text: string,
  baseUrl: string,
): { json: any; errorMsg: string | null } {
  const trimmed = String(text || "").trim();
  const isHtml = /^<\s*(!doctype|html)\b/i.test(trimmed);
  let json: any = {};
  if (!isHtml && trimmed) {
    try {
      json = JSON.parse(trimmed);
    } catch {
      json = { message: trimmed.slice(0, 240) };
    }
  }

  if (status >= 200 && status < 300) {
    if (isHtml) {
      return {
        json: {},
        errorMsg: `Unexpected HTML response from server (${baseUrl}). Check your API configuration.`,
      };
    }
    return { json, errorMsg: null };
  }

  if (isHtml) {
    if (status === 413) {
      return {
        json: {},
        errorMsg: "Selected image is too large for the server. Please crop or capture a smaller photo.",
      };
    }
    if (status === 404 || status === 405) {
      return {
        json: {},
        errorMsg: `API endpoint unavailable on ${baseUrl} (HTTP ${status}). Deploy or start the latest website server.`,
      };
    }
    return {
      json: {},
      errorMsg: `Server returned HTTP ${status} (${baseUrl}). Please try again shortly.`,
    };
  }

  return {
    json,
    errorMsg:
      json?.error ||
      json?.message ||
      `Request failed (${status})`,
  };
}

function normalizeTransportError(
  err: any,
  baseUrl: string,
  timedOut: boolean,
  fallbackContext = "request",
): Error {
  const message = String(err?.message || "");
  if (timedOut) {
    return Object.assign(
      new Error(`Server ${fallbackContext} timed out (${baseUrl}). Please check your connection and retry.`),
      { status: 408, isNetworkError: true },
    );
  }
  if (
    err?.name === "AbortError" ||
    /request has been canceled|request was aborted|operation was aborted|\baborted\b/i.test(
      message,
    )
  ) {
    return Object.assign(
      new Error(`Connection was interrupted while reaching ${baseUrl}. Please try again.`),
      { status: 0, isNetworkError: true },
    );
  }
  if (
    /network request failed|failed to fetch|fetch failed|econnrefused|network error/i.test(
      message,
    )
  ) {
    return Object.assign(
      new Error(
        `Unable to reach server (${baseUrl}). Check your internet connection or API configuration.`,
      ),
      { status: 0, isNetworkError: true },
    );
  }
  return err instanceof Error ? err : new Error(message || "Network request failed.");
}

/**
 * Native multipart/form-data upload via React Native XMLHttpRequest.
 * Avoids Expo SDK's WinterCG fetch/convertFormData limitation on `{ uri }` parts
 * and eliminates multi-MB base64 JSON serialization overhead.
 */
function uploadFormDataWithXhr<T>(
  url: string,
  baseUrl: string,
  token: string,
  formData: FormData,
  timeoutMs: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Accept", "application/json");

    xhr.onload = () => {
      const { json, errorMsg } = parseServerResponse(
        xhr.status,
        xhr.responseText || "",
        baseUrl,
      );
      if (errorMsg) {
        const err: any = new Error(errorMsg);
        err.status = xhr.status;
        err.data = json;
        err.code = json?.code;
        reject(err);
        return;
      }
      resolve(json as T);
    };

    xhr.ontimeout = () => {
      reject(
        normalizeTransportError(
          new Error("timeout"),
          baseUrl,
          true,
          "upload",
        ),
      );
    };

    xhr.onabort = () => {
      reject(
        Object.assign(
          new Error("Upload was canceled before completion. Please try again."),
          { status: 0, isNetworkError: true },
        ),
      );
    };

    xhr.onerror = () => {
      reject(
        Object.assign(
          new Error(
            `Unable to reach server (${baseUrl}) while uploading photo. Check your internet connection or API URL.`,
          ),
          { status: 0, isNetworkError: true },
        ),
      );
    };

    xhr.send(formData as any);
  });
}

const inFlightGetRequests = new Map<string, Promise<any>>();

export async function apiRequest<T = any>(
  endpoint: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const baseUrl = await getApiBaseUrl();
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = `${baseUrl}${path}`;

  const method = (options.method || (options.data ? "POST" : "GET")).toUpperCase();
  const dedupeKey = method === "GET" ? `${method}:${url}` : null;
  if (dedupeKey && inFlightGetRequests.has(dedupeKey)) {
    return inFlightGetRequests.get(dedupeKey) as Promise<T>;
  }

  const token = await getAuthToken(false);
  if (options.requireAuth && !token) {
    throw Object.assign(new Error("Authentication session expired. Please sign in again."), {
      status: 401,
    });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const body = options.data !== undefined ? JSON.stringify(options.data) : undefined;
  const timeoutMs = options.timeoutMs ?? 12000;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;

  const exec = (async (): Promise<T> => {
    try {
      const response = await fetch(url, {
        ...options,
        method,
        headers,
        body,
        ...(controller ? { signal: controller.signal } : {}),
      });

      const text = await response.text();
      const { json, errorMsg } = parseServerResponse(response.status, text, baseUrl);

      if (errorMsg) {
        const err: any = new Error(errorMsg);
        err.status = response.status;
        err.data = json;
        err.code = json?.code;
        throw err;
      }

      return json as T;
    } catch (err: any) {
      throw normalizeTransportError(err, baseUrl, timedOut, "request");
    } finally {
      if (timer) clearTimeout(timer);
      if (dedupeKey) inFlightGetRequests.delete(dedupeKey);
    }
  })();

  if (dedupeKey) {
    inFlightGetRequests.set(dedupeKey, exec);
  }
  return exec;
}

export type PartnerMediaUploadKind =
  | "kyc"
  | "profile-partner"
  | "booking-start"
  | "booking-complete"
  | "booking-pause-damaged"
  | "booking-pause-resume"
  | "settlement-proof";

export const PartnerApi = {
  // Authentication
  partnerLogin: (data: { identifier: string; password: string }) =>
    apiRequest<{
      ok: boolean;
      uid: string;
      customToken: string;
      verificationStatus?: string;
    }>("/api/partners/auth/login", { method: "POST", data }),

  sendPartnerLoginOtp: (identifier: string) =>
    apiRequest<{ ok: boolean; maskedEmail: string; cooldownSeconds: number }>(
      "/api/partners/auth/send-otp",
      { method: "POST", data: { identifier } },
    ),

  verifyPartnerLoginOtp: (data: { identifier: string; otp: string }) =>
    apiRequest<{
      ok: boolean;
      uid: string;
      customToken: string;
      verificationStatus?: string;
    }>("/api/partners/auth/verify-otp", { method: "POST", data }),

  // Media upload (multipart FormData from fileUri via native XHR, with dataUrl fallback)
  uploadMedia: async (data: {
    kind: PartnerMediaUploadKind;
    fileUri?: string;
    mimeType?: string;
    fileName?: string;
    dataUrl?: string;
    ownerId?: string;
    bookingId?: string;
    side?: string;
    slot?: string;
  }): Promise<{ ok: boolean; url: string; publicId: string; bytes: number }> => {
    const uploadTimeoutMs = 90000;
    const baseUrl = await getApiBaseUrl();
    const url = `${baseUrl}/api/partners/upload-media`;
    const token = await getAuthToken(false);
    if (!token) {
      throw Object.assign(new Error("Authentication session expired. Please sign in again."), {
        status: 401,
      });
    }

    const mime = data.mimeType || "image/jpeg";
    const fileName = data.fileName || `${data.side || data.kind || "photo"}.jpg`;

    if (data.fileUri) {
      const formData = new FormData();
      formData.append("kind", data.kind);
      if (data.ownerId && data.ownerId.trim()) formData.append("ownerId", data.ownerId.trim());
      if (data.bookingId && data.bookingId.trim()) {
        formData.append("bookingId", data.bookingId.trim());
      }
      if (data.side && data.side.trim()) formData.append("side", data.side.trim());
      if (data.slot && data.slot.trim()) formData.append("slot", data.slot.trim());

      if (Platform.OS === "web") {
        try {
          const blobRes = await fetch(data.fileUri);
          const blob = await blobRes.blob();
          formData.append("file", blob, fileName);
          const controller =
            typeof AbortController !== "undefined" ? new AbortController() : null;
          let timedOut = false;
          const timer = controller
            ? setTimeout(() => {
                timedOut = true;
                controller.abort();
              }, uploadTimeoutMs)
            : null;
          try {
            const response = await fetch(url, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/json",
              },
              body: formData,
              ...(controller ? { signal: controller.signal } : {}),
            });
            const text = await response.text();
            const { json, errorMsg } = parseServerResponse(response.status, text, baseUrl);
            if (errorMsg) {
              const err: any = new Error(errorMsg);
              err.status = response.status;
              err.data = json;
              throw err;
            }
            return json;
          } catch (err: any) {
            if (!data.dataUrl) {
              throw normalizeTransportError(err, baseUrl, timedOut, "upload");
            }
          } finally {
            if (timer) clearTimeout(timer);
          }
        } catch (err: any) {
          if (!data.dataUrl) {
            throw normalizeTransportError(err, baseUrl, false, "upload");
          }
        }
      } else {
        formData.append("file", {
          uri: data.fileUri,
          name: fileName,
          type: mime,
        } as any);
        return uploadFormDataWithXhr<{
          ok: boolean;
          url: string;
          publicId: string;
          bytes: number;
        }>(url, baseUrl, token, formData, uploadTimeoutMs);
      }
    }

    if (!data.dataUrl) {
      throw new Error("No image file data available to upload.");
    }

    return apiRequest<{ ok: boolean; url: string; publicId: string; bytes: number }>(
      "/api/partners/upload-media",
      {
        method: "POST",
        data: {
          kind: data.kind,
          dataUrl: data.dataUrl,
          ownerId: data.ownerId,
          bookingId: data.bookingId,
          side: data.side,
          slot: data.slot,
          fileName,
        },
        requireAuth: true,
        timeoutMs: uploadTimeoutMs,
      },
    );
  },

  // Wallet & Settlements
  getWallet: (limit = 40) =>
    apiRequest(`/api/partners/wallet?limit=${limit}`, { requireAuth: true }),

  getMonthlyEarnings: (monthKey: string) =>
    apiRequest<{
      ok: boolean;
      monthDetail?: {
        monthKey: string;
        totalEarningsRupees: number;
        totalJobs: number;
        days: Array<{
          dateKey: string;
          totalEarningsRupees: number;
          jobsCount: number;
          bookings: Array<{
            bookingId: string;
            bookingCode: string;
            serviceName: string;
            variationName?: string;
            customerName: string;
            completedAtMs: number;
            dateKey?: string;
            customerTotalRupees: number;
            partnerEarningRupees: number;
            paymentMethod: string;
            paymentMode?: "CASH" | "ONLINE" | "VISIT_ONLY";
          }>;
        }>;
      };
    }>(`/api/partners/wallet?month=${encodeURIComponent(monthKey)}`, {
      requireAuth: true,
    }),

  requestPayout: (data: { amountRupees: number; amount?: number; amountPaise?: number }) =>
    apiRequest("/api/partners/payout-request", {
      method: "POST",
      data: {
        amountRupees: data.amountRupees,
        amount: data.amount ?? data.amountRupees,
        amountPaise: data.amountPaise ?? Math.round(data.amountRupees * 100),
      },
      requireAuth: true,
    }),

  submitSettlement: (data: {
    amountPaise: number;
    paymentReference: string;
    proofUrl?: string;
    settlementDate?: string;
    settlementId?: string;
  }) =>
    apiRequest("/api/partners/settlements/submit", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  createWalletPayOrder: (amountPaise?: number) =>
    apiRequest("/api/partners/wallet/pay/create-order", {
      method: "POST",
      data:
        amountPaise != null && Number.isFinite(amountPaise)
          ? { amountPaise: Math.round(amountPaise), amountRupees: amountPaise / 100 }
          : {},
      requireAuth: true,
    }),

  verifyWalletPay: (data: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) =>
    apiRequest("/api/partners/wallet/pay/verify", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  // Booking Operations & Job Execution
  respondAssignment: (data: { bookingId: string; action: "accept" | "decline" | "timeout" }) =>
    apiRequest("/api/bookings/assignment-response", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  sendStartOtp: (bookingId: string, partnerLat?: number, partnerLng?: number) =>
    apiRequest<{
      ok: boolean;
      sent: boolean;
      cooldownSeconds: number;
      expiresInMinutes: number;
      message?: string;
    }>("/api/bookings/send-start-otp", {
      method: "POST",
      data: {
        bookingId,
        ...(partnerLat != null && partnerLng != null ? { partnerLat, partnerLng } : {}),
      },
      requireAuth: true,
    }),

  updateBookingLifecycle: (
    bookingId: string,
    lifecycleStatus: "PARTNER_ON_THE_WAY" | "PARTNER_ARRIVED",
  ) =>
    apiRequest<{
      ok: boolean;
      bookingId?: string;
      lifecycleStatus?: string;
      alreadyUpdated?: boolean;
    }>("/api/bookings/lifecycle", {
      method: "POST",
      data: { bookingId, lifecycleStatus },
      requireAuth: true,
    }),

  updateBookingTracking: (data: {
    bookingId: string;
    lat?: number;
    lng?: number;
    accuracyMeters?: number;
    heading?: number;
    speed?: number;
    active?: boolean;
  }) =>
    apiRequest<{ ok: boolean; active?: boolean; updatedAtMs?: number }>(
      "/api/bookings/tracking",
      {
        method: "POST",
        data,
        requireAuth: true,
      },
    ),

  startJob: (data: {
    bookingId: string;
    otp: string;
    partnerLat?: number;
    partnerLng?: number;
    startPhotoUrl?: string;
  }) =>
    apiRequest<{ ok: boolean; startedAt?: string }>("/api/bookings/start-job", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  getServerTime: () =>
    apiRequest<{ ok: boolean; nowMs: number; iso: string; timezone: string }>(
      "/api/server-time",
      { method: "GET", requireAuth: false },
    ),

  getCallEligibility: (bookingId: string) =>
    apiRequest<{
      ok: boolean;
      bookingId: string;
      eligible: boolean;
      reason: string;
      scheduledStartMs: number | null;
      unlockAtMs: number | null;
      unlockAtLabel: string | null;
      serverNowMs: number;
      msUntilUnlock: number;
      phone?: string;
    }>(`/api/bookings/call-eligibility?bookingId=${encodeURIComponent(bookingId)}`, {
      method: "GET",
      requireAuth: true,
    }),

  partnerCancelBooking: (data: {
    bookingId: string;
    reason: string;
    details?: string;
  }) =>
    apiRequest<{
      ok: boolean;
      bookingId: string;
      cancelledBy: string;
      reason: string;
      reassigned: boolean;
      findingPartner: boolean;
      newStatus: string;
    }>("/api/bookings/partner-cancel", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  requestStartFallback: (data: {
    bookingId: string;
    lastFourDigits: string;
    partnerLat?: number;
    partnerLng?: number;
    startPhotoUrl?: string;
  }) =>
    apiRequest<{
      ok: boolean;
      status: string;
      requestId: string;
      expiresAt: string;
      message: string;
    }>("/api/bookings/start-fallback/request", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  verifyAdminFallbackCode: (data: {
    bookingId: string;
    code: string;
    partnerLat?: number;
    partnerLng?: number;
    startPhotoUrl?: string;
  }) =>
    apiRequest<{ ok: boolean; method: string }>("/api/bookings/start-fallback/verify-code", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  closeVisitOnly: (data: {
    bookingId: string;
    paymentMethod: "CASH" | "ONLINE";
    notes?: string;
  }) =>
    apiRequest<{
      ok: boolean;
      visitCharge: number;
      partnerEarning: number;
      companyCommission: number;
      paymentStatus?: string;
      paymentRequired?: boolean;
    }>("/api/bookings/close-visit-only", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  proposeJobChanges: (data: {
    bookingId: string;
    skip?: boolean;
    replacementService?: {
      serviceId: string;
      variationId?: string;
      variationName?: string;
      title?: string;
    } | null;
    proposedAdditionalServices?: Array<{ id: string; quantity: number }>;
    proposedSpareParts?: Array<{ id: string; quantity: number }>;
    notes?: string;
  }) =>
    apiRequest("/api/bookings/propose-changes", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  getPartnerFreeSlots: (date: string, bookingId?: string) =>
    apiRequest<{
      ok: boolean;
      date: string;
      durationMinutes?: number;
      slots: Array<{
        id?: string;
        slotIndex: number;
        startMin?: number;
        endMin?: number;
        durationMinutes?: number;
        touchedSlotIndices?: number[];
        label: string;
        shortLabel?: string;
        slotDocId: string;
      }>;
    }>(
      `/api/bookings/partner-free-slots?date=${encodeURIComponent(date)}${
        bookingId ? `&bookingId=${encodeURIComponent(bookingId)}` : ""
      }`,
      { requireAuth: true },
    ),

  requestPauseJob: (data: {
    bookingId: string;
    reason: string;
    notes?: string;
    damagedPartImageUrl: string;
    expectedReturnDate: string;
    expectedReturnSlotIndex: number;
    expectedReturnSlotId?: string;
    expectedReturnStartMin?: number;
    expectedReturnEndMin?: number;
    expectedReturnSlotLabel?: string;
  }) =>
    apiRequest("/api/bookings/pause-request", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  resumePausedJob: (data: {
    bookingId: string;
    resumePartImageUrl: string;
    notes?: string;
  }) =>
    apiRequest("/api/bookings/resume-job", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  saveCompletionPhotos: (data: {
    bookingId: string;
    photoUrls: string[];
    notes?: string;
  }) =>
    apiRequest("/api/bookings/completion-photos", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  createBookingPaymentIntent: (data: {
    bookingId: string;
    mode: "upi" | "qr";
  }) =>
    apiRequest<{
      ok: boolean;
      mode: "upi" | "qr";
      bookingId: string;
      amount: number;
      amountPaise: number;
      orderId?: string;
      keyId?: string;
      upiUri?: string;
      paymentUrl?: string;
      qrImageUrl?: string;
      qrPayload?: string;
      merchantName: string;
      merchantVpa?: string;
      status: string;
      requiresManualVerifyNotice?: string;
    }>("/api/payments/razorpay/partner-collect", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  getBookingPaymentStatus: (bookingId: string) =>
    apiRequest<{
      ok: boolean;
      bookingId: string;
      status: string;
      paymentStatus: string;
      paid: boolean;
      method?: string;
      amount: number;
      invoicePdfUrl?: string;
      invoiceNumber?: string;
    }>(`/api/bookings/payment-status?bookingId=${encodeURIComponent(bookingId)}`, {
      requireAuth: true,
    }),

  collectCash: (data: {
    bookingId: string;
    amount: number;
    collectedAmount?: number;
    idempotencyKey?: string;
  }) =>
    apiRequest("/api/bookings/collect-cash", {
      method: "POST",
      data,
      requireAuth: true,
    }),

  // KYC Onboarding
  submitKyc: (data: any) =>
    apiRequest("/api/partners/kyc/submit", {
      method: "POST",
      data: { ...data, action: "submit" },
      requireAuth: true,
    }),

  saveKycDraft: (data: any) =>
    apiRequest("/api/partners/kyc/submit", {
      method: "POST",
      data: { ...data, action: "save-draft" },
      requireAuth: true,
    }),

  // Calendar & Slot Availability (server-enforced IST past-slot protection)
  updateCalendarSlot: (data: {
    partnerId?: string;
    dateKey: string;
    slotIndex: number;
    makeAvailable: boolean;
    reason?: string;
  }) =>
    apiRequest<{
      ok: boolean;
      dateKey: string;
      slotIndex: number;
      makeAvailable: boolean;
    }>("/api/partners/calendar/slots", {
      method: "POST",
      data: { action: "toggle", ...data },
      requireAuth: true,
    }),

  applyCalendarBreak: (data: {
    partnerId?: string;
    startDateKey: string;
    endDateKey: string;
    reason?: string;
  }) =>
    apiRequest<{
      ok: boolean;
      daysMarked: number;
      writtenSlots: number;
      skippedBookedSlots: number;
      skippedPastSlots: number;
    }>("/api/partners/calendar/slots", {
      method: "POST",
      data: { action: "break", ...data },
      requireAuth: true,
    }),

  // Chat SSO
  createChatToken: (bookingId?: string) =>
    apiRequest<{
      configured: boolean;
      chatOrigin: string;
      assertion: string;
      role: string;
    }>("/api/chat/token", {
      method: "POST",
      data: bookingId ? { bookingId } : {},
      requireAuth: true,
    }),

  // Push Notification Token Registration
  registerPushToken: (data: {
    token: string;
    tokenType?: "fcm" | "expo";
    platform?: string;
    device?: string;
    permission?: string;
  }) =>
    apiRequest<{ ok: boolean }>("/api/notifications/register-token", {
      method: "POST",
      data: { role: "partner", ...data },
      requireAuth: true,
    }),
};
