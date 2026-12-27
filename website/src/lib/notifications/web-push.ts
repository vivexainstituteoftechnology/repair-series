"use client";

import { Capacitor } from "@capacitor/core";
import { doc, arrayUnion, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirebaseApp } from "@/lib/firebase/client";
import { getDb } from "@/lib/firebase/firestore";

export type WebPushStatus =
  | "granted"
  | "default"
  | "denied"
  | "unsupported"
  | "vapid_missing"
  | "error";

export function isWebPushSupported(): boolean {
  if (typeof window === "undefined" || Capacitor.isNativePlatform()) return false;
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function getWebNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || Capacitor.isNativePlatform() || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function postTokenToBackend(params: {
  idToken: string;
  token: string;
  tokenType?: "fcm" | "expo";
  role?: "customer" | "partner" | "technician" | "admin";
  platform?: string;
  device?: string;
  apiBaseUrl?: string;
}): Promise<boolean> {
  try {
    const base = (params.apiBaseUrl || "").replace(/\/+$/, "");
    const url = `${base}/api/notifications/register-token`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        token: params.token,
        tokenType: params.tokenType || "fcm",
        role: params.role || "customer",
        platform: params.platform || "web",
        device: params.device || (typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 100) : "web"),
        permission: "granted",
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function registerCustomerWebPush(params: {
  uid: string;
  idToken: string;
  promptPermission?: boolean;
  apiBaseUrl?: string;
}): Promise<{ ok: boolean; status: WebPushStatus; token?: string }> {
  if (!isWebPushSupported()) {
    return { ok: false, status: "unsupported" };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === "default" && params.promptPermission) {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return { ok: false, status: "error" };
    }
  }

  if (permission === "denied") {
    return { ok: false, status: "denied" };
  }
  if (permission !== "granted") {
    return { ok: false, status: "default" };
  }

  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim() || "";
  if (!vapidKey) {
    return { ok: false, status: "vapid_missing" };
  }

  try {
    const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    const messagingMod = await import("firebase/messaging");
    const supported = await messagingMod.isSupported().catch(() => false);
    if (!supported) {
      return { ok: false, status: "unsupported" };
    }

    const app = getFirebaseApp();
    if (!app) return { ok: false, status: "unsupported" };
    const messaging = messagingMod.getMessaging(app);
    const token = await messagingMod.getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: reg,
    });

    if (!token) {
      return { ok: false, status: "error" };
    }

    await postTokenToBackend({
      idToken: params.idToken,
      token,
      tokenType: "fcm",
      role: "customer",
      platform: "web",
      apiBaseUrl: params.apiBaseUrl,
    });

    const db = getDb();
    if (db) {
      await setDoc(
        doc(db, "customers", params.uid),
        {
          fcmToken: token,
          fcmTokens: arrayUnion(token),
          notificationPermission: "granted",
          pushPlatform: "web",
          lastTokenUpdatedAt: serverTimestamp(),
        },
        { merge: true },
      ).catch(() => undefined);
    }

    return { ok: true, status: "granted", token };
  } catch (err) {
    console.warn("[web-push] Failed registering customer FCM token:", err);
    return { ok: false, status: "error" };
  }
}

export async function subscribeForegroundWebPush(
  onPayload: (payload: { title: string; body: string; link?: string; data?: Record<string, string> }) => void,
): Promise<() => void> {
  const cleanups: Array<() => void> = [];

  if (typeof window !== "undefined" && "serviceWorker" in navigator) {
    const swListener = (event: MessageEvent) => {
      const msg = event.data;
      if (msg?.type === "REPAIR_SERIES_PUSH") {
        onPayload({
          title: String(msg.title || "Repair Series Update"),
          body: String(msg.body || ""),
          link: msg.data?.link ? String(msg.data.link) : undefined,
          data: msg.data,
        });
      }
    };
    navigator.serviceWorker.addEventListener("message", swListener);
    cleanups.push(() => navigator.serviceWorker.removeEventListener("message", swListener));
  }

  try {
    const messagingMod = await import("firebase/messaging");
    const supported = await messagingMod.isSupported().catch(() => false);
    if (supported) {
      const app = getFirebaseApp();
      if (app) {
        const messaging = messagingMod.getMessaging(app);
        const unsub = messagingMod.onMessage(messaging, (payload) => {
          const title = payload.notification?.title || payload.data?.title || "Repair Series Update";
          const body = payload.notification?.body || payload.data?.body || "";
          onPayload({
            title: String(title),
            body: String(body),
            link: payload.data?.link ? String(payload.data.link) : undefined,
            data: payload.data,
          });
        });
        cleanups.push(unsub);
      }
    }
  } catch {
    // Non-fatal in unsupported browsers / Capacitor WebView
  }

  return () => {
    cleanups.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  };
}

export async function showBrowserNotification(params: {
  title: string;
  body: string;
  link?: string;
  tag?: string;
}): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
      if (reg) {
        await reg.showNotification(params.title, {
          body: params.body,
          icon: "/favicon.ico",
          tag: params.tag || "repair-series-live",
          data: { link: params.link || "/dashboard/bookings" },
        });
        return;
      }
    }
  } catch {
    // fallback to window Notification
  }

  try {
    const n = new Notification(params.title, {
      body: params.body,
      icon: "/favicon.ico",
      tag: params.tag || "repair-series-live",
    });
    n.onclick = () => {
      window.focus();
      if (params.link) {
        window.location.href = params.link;
      }
      n.close();
    };
  } catch {
    // Some mobile WebViews forbid direct Notification constructor
  }
}

export function playSoftNotificationChime(): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch {
    // Autoplay blocked before user gesture
  }
}
