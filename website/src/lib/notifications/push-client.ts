"use client";

import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import {
  PushNotifications,
  type ActionPerformed,
  type PushNotificationSchema,
  type Token,
} from "@capacitor/push-notifications";
import {
  arrayRemove,
  arrayUnion,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { bookingDetailHref } from "@/lib/booking/routes";
import { getDb } from "@/lib/firebase/firestore";

const TOKEN_PREF_KEY = "rs_device_fcm_token";
const PENDING_NAV_PREF_KEY = "rs_pending_push_nav_href";
const ANDROID_CHANNEL_ID = "booking-updates-v2";

export type ForegroundPushDetail = {
  title: string;
  body: string;
  href: string;
  bookingId?: string;
};

let listenersAttached = false;
let permissionPromptedInSession = false;
let activeUid: string | null = null;
let cachedToken: string | null = null;
let lastSyncedKey = "";
let pendingDeepLink: string | null = null;
let lastHandledAction = { key: "", at: 0 };
let navigationHandler: ((href: string) => void) | null = null;

function resolveNotificationHref(data: Record<string, unknown> | undefined): string {
  const type = String(data?.type || "").trim().toLowerCase();
  const rawUrl = String(data?.url || data?.link || "").trim();
  if (type === "post_booking_feedback" && /^https?:\/\//i.test(rawUrl)) {
    return rawUrl;
  }
  const bookingId = String(data?.bookingId || "").trim();
  if (bookingId) return bookingDetailHref(bookingId);
  if (rawUrl.startsWith("/") || /^https?:\/\//i.test(rawUrl)) return rawUrl;
  return "/dashboard/bookings";
}

async function persistTokenForUser(uid: string, token: string): Promise<void> {
  const cleanUid = String(uid || "").trim();
  const cleanToken = String(token || "").trim();
  if (!cleanUid || !cleanToken || cleanToken.length < 20) return;

  const syncKey = `${cleanUid}:${cleanToken}`;
  if (syncKey === lastSyncedKey) return;

  const db = getDb();
  if (!db) return;

  try {
    await setDoc(
      doc(db, "customers", cleanUid),
      {
        fcmTokens: arrayUnion(cleanToken),
        devicePushToken: cleanToken,
        devicePushType: "fcm",
        devicePlatform: Capacitor.getPlatform(),
        pushPermissionStatus: "granted",
        pushUpdatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    lastSyncedKey = syncKey;
  } catch (err) {
    console.warn("[push] Failed to persist FCM token:", err);
  }
}

async function saveCachedToken(token: string): Promise<void> {
  const clean = String(token || "").trim();
  if (!clean) return;
  cachedToken = clean;
  await Preferences.set({ key: TOKEN_PREF_KEY, value: clean }).catch(() => undefined);
}

async function getCachedToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  try {
    const res = await Preferences.get({ key: TOKEN_PREF_KEY });
    cachedToken = res.value || null;
    return cachedToken;
  } catch {
    return null;
  }
}

export async function initializeNativePushListeners(): Promise<void> {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
  if (listenersAttached) return;
  listenersAttached = true;

  if (Capacitor.getPlatform() === "android") {
    await PushNotifications.createChannel({
      id: ANDROID_CHANNEL_ID,
      name: "Booking Updates",
      description: "Live booking confirmation, technician arrival, and payment alerts.",
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      sound: "default",
    }).catch(() => undefined);
  }

  await PushNotifications.addListener("registration", (token: Token) => {
    const value = String(token?.value || "").trim();
    if (!value) return;
    void saveCachedToken(value);
    if (activeUid) {
      void persistTokenForUser(activeUid, value);
    }
  });

  await PushNotifications.addListener("registrationError", (err) => {
    console.warn("[push] FCM registration error:", err);
  });

  await PushNotifications.addListener(
    "pushNotificationReceived",
    (notification: PushNotificationSchema) => {
      const data = (notification?.data || {}) as Record<string, unknown>;
      const href = resolveNotificationHref(data);
      const detail: ForegroundPushDetail = {
        title: String(notification?.title || "Booking Update"),
        body: String(notification?.body || "Tap to view latest booking details."),
        href,
        bookingId: String(data?.bookingId || "").trim() || undefined,
      };
      window.dispatchEvent(new CustomEvent("rs-push-foreground", { detail }));
    },
  );

  await PushNotifications.addListener(
    "pushNotificationActionPerformed",
    (action: ActionPerformed) => {
      const data = (action?.notification?.data || {}) as Record<string, unknown>;
      const href = resolveNotificationHref(data);
      const notifId = String(action?.notification?.id || href);
      const dedupeKey = `${notifId}:${href}`;
      const now = Date.now();
      if (lastHandledAction.key === dedupeKey && now - lastHandledAction.at < 4000) {
        return;
      }
      lastHandledAction = { key: dedupeKey, at: now };

      if (navigationHandler) {
        navigationHandler(href);
      } else {
        pendingDeepLink = href;
        void Preferences.set({ key: PENDING_NAV_PREF_KEY, value: href }).catch(
          () => undefined,
        );
      }
    },
  );
}

export function setPushNavigationHandler(handler: ((href: string) => void) | null): void {
  navigationHandler = handler;
  if (handler && pendingDeepLink) {
    const target = pendingDeepLink;
    pendingDeepLink = null;
    void Preferences.remove({ key: PENDING_NAV_PREF_KEY }).catch(() => undefined);
    handler(target);
    return;
  }
  if (handler) {
    void Preferences.get({ key: PENDING_NAV_PREF_KEY })
      .then((res) => {
        if (res.value) {
          void Preferences.remove({ key: PENDING_NAV_PREF_KEY }).catch(() => undefined);
          handler(res.value);
        }
      })
      .catch(() => undefined);
  }
}

export async function ensureNativePushRegistered(uid: string): Promise<void> {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return;
  const cleanUid = String(uid || "").trim();
  if (!cleanUid) return;
  activeUid = cleanUid;

  await initializeNativePushListeners();
  await new Promise((resolve) => setTimeout(resolve, 150));

  try {
    let perm = await PushNotifications.checkPermissions();
    if (
      (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") &&
      !permissionPromptedInSession
    ) {
      permissionPromptedInSession = true;
      perm = await PushNotifications.requestPermissions();
    }

    if (perm.receive === "granted") {
      await PushNotifications.register();
      const token = await getCachedToken();
      if (token) {
        await persistTokenForUser(cleanUid, token);
      }
    } else if (perm.receive === "denied") {
      const db = getDb();
      if (db) {
        await setDoc(
          doc(db, "customers", cleanUid),
          { pushPermissionStatus: "denied", pushUpdatedAt: serverTimestamp() },
          { merge: true },
        ).catch(() => undefined);
      }
    }
  } catch (err) {
    console.warn("[push] Registration check failed:", err);
  }
}

export async function removeCurrentDevicePushToken(uid?: string | null): Promise<void> {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) {
    activeUid = null;
    lastSyncedKey = "";
    return;
  }
  const targetUid = String(uid || activeUid || "").trim();
  activeUid = null;
  lastSyncedKey = "";

  try {
    const token = await getCachedToken();
    const db = getDb();
    if (targetUid && token && db) {
      await updateDoc(doc(db, "customers", targetUid), {
        fcmTokens: arrayRemove(token),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  } catch {
    /* non-blocking on logout */
  }
}
