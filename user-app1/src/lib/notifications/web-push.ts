"use client";

import { Capacitor } from "@capacitor/core";
import { doc, arrayUnion, getFirestore, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirebaseApp } from "@/lib/firebase/client";
import { nativeSafeFetch } from "@/lib/capacitor-api";

export type WebPushStatus =
  | "granted"
  | "default"
  | "denied"
  | "unsupported"
  | "vapid_missing"
  | "error";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "https://www.repairseries.in"
).replace(/\/+$/, "");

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
}): Promise<boolean> {
  try {
    const url = `${API_BASE}/api/notifications/register-token`;
    const fetcher = Capacitor.isNativePlatform() ? nativeSafeFetch : fetch;
    const res = await fetcher(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        token: params.token,
        tokenType: params.tokenType || "fcm",
        role: params.role || "customer",
        platform: params.platform || (Capacitor.isNativePlatform() ? Capacitor.getPlatform() : "web"),
        device: params.device || (typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 100) : "app"),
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

  if (permission === "denied") return { ok: false, status: "denied" };
  if (permission !== "granted") return { ok: false, status: "default" };

  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim() || "";
  if (!vapidKey) return { ok: false, status: "vapid_missing" };

  try {
    const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    const messagingMod = await import("firebase/messaging");
    const supported = await messagingMod.isSupported().catch(() => false);
    if (!supported) return { ok: false, status: "unsupported" };

    const app = getFirebaseApp();
    if (!app) return { ok: false, status: "unsupported" };
    const messaging = messagingMod.getMessaging(app);
    const token = await messagingMod.getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: reg,
    });
    if (!token) return { ok: false, status: "error" };

    await postTokenToBackend({
      idToken: params.idToken,
      token,
      tokenType: "fcm",
      role: "customer",
      platform: "web",
    });

    const db = getFirestore(app);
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

    return { ok: true, status: "granted", token };
  } catch {
    return { ok: false, status: "error" };
  }
}

export async function subscribeForegroundWebPush(
  onPayload: (payload: { title: string; body: string; link?: string; data?: Record<string, string> }) => void,
): Promise<() => void> {
  if (typeof window === "undefined" || Capacitor.isNativePlatform()) return () => {};
  const cleanups: Array<() => void> = [];

  if ("serviceWorker" in navigator) {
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
    // ignore before user gesture
  }
}
