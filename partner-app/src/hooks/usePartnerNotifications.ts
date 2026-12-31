import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  arrayUnion,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../services/firebase";
import { PartnerApi } from "../services/apiClient";
import { navigateToRoute } from "../navigation/navigationRef";

export interface PartnerInboxItem {
  id: string;
  source: "inbox" | "broadcast" | "admin";
  type: "booking" | "payment" | "system" | "broadcast";
  eventType?: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  bookingId?: string | null;
  link?: string | null;
  createdAtMs: number;
}

const READ_BROADCAST_KEY_PREFIX = "rs_partner_read_broadcasts_";
const ANDROID_ALERT_CHANNEL = "incoming-booking-v2";

function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof (raw as { toMillis?: () => number }).toMillis === "function") {
    return (raw as { toMillis: () => number }).toMillis();
  }
  if (raw instanceof Date) return raw.getTime();
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatTimeAgo(ms: number): string {
  if (!ms) return "Just now";
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function classifyType(eventType: string): "booking" | "payment" | "system" | "broadcast" {
  const lower = eventType.toLowerCase();
  if (lower === "broadcast" || lower === "announcement" || lower === "admin_broadcast") {
    return "broadcast";
  }
  if (/payout|settlement|cash|payment|earning|wallet/.test(lower)) return "payment";
  if (/booking|assign|otp|pause|addon|add_on|job|start|complete|cancel|reschedule/.test(lower)) {
    return "booking";
  }
  return "system";
}

function resolveNotificationTarget(data: Record<string, any>): void {
  const bookingId = data?.bookingId ? String(data.bookingId) : "";
  if (bookingId) {
    navigateToRoute("BookingDetail", { bookingId });
    return;
  }
  const route = data?.screen || data?.link || "";
  if (route === "/earnings" || route === "Earnings") {
    navigateToRoute("Earnings");
  } else if (route === "/calendar" || route === "Calendar") {
    navigateToRoute("Calendar");
  } else if (route === "/target" || route === "Target") {
    navigateToRoute("Target");
  } else {
    navigateToRoute("Alerts");
  }
}

export async function syncPartnerPushTokensNow(uid: string): Promise<void> {
  if (!uid || Platform.OS === "web") return;
  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    if (finalStatus !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== "granted") {
      await setDoc(
        doc(db, "technicians", uid),
        { notificationPermission: String(finalStatus), updatedAt: serverTimestamp() },
        { merge: true },
      ).catch(() => undefined);
      return;
    }

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(ANDROID_ALERT_CHANNEL, {
        name: "Repair Series Job Alerts",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 200, 250],
        sound: "booking_alert.mp3",
        enableVibrate: true,
      }).catch(() => undefined);

      await Notifications.setNotificationChannelAsync("booking-updates", {
        name: "Booking & Account Updates",
        importance: Notifications.AndroidImportance.HIGH,
        sound: "default",
      }).catch(() => undefined);
    }

    let nativeFcmToken: string | null = null;
    let expoToken: string | null = null;

    const deviceTok = await Notifications.getDevicePushTokenAsync().catch(() => null);
    if (deviceTok?.data) {
      nativeFcmToken = String(deviceTok.data).trim();
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const projectId: string =
        require("../../app.json")?.expo?.extra?.eas?.projectId ||
        "6f39e4d9-bbb2-4148-a7c0-f797073c4049";
      const expoTok = await Notifications.getExpoPushTokenAsync({ projectId });
      if (expoTok?.data) expoToken = String(expoTok.data).trim();
    } catch {
      // Optional if FCM direct token succeeded
    }

    const techPatch: Record<string, unknown> = {
      notificationPermission: "granted",
      pushPlatform: Platform.OS,
      lastTokenUpdatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (nativeFcmToken) {
      techPatch.fcmToken = nativeFcmToken;
      techPatch.devicePushToken = nativeFcmToken;
      techPatch.fcmTokens = arrayUnion(nativeFcmToken);
    }
    if (expoToken) {
      techPatch.expoPushToken = expoToken;
      techPatch.expoTokens = arrayUnion(expoToken);
    }

    await setDoc(doc(db, "technicians", uid), techPatch, { merge: true }).catch(() => undefined);

    if (nativeFcmToken) {
      await PartnerApi.registerPushToken({
        token: nativeFcmToken,
        tokenType: "fcm",
        platform: Platform.OS,
      }).catch(() => undefined);
    }
    if (expoToken) {
      await PartnerApi.registerPushToken({
        token: expoToken,
        tokenType: "expo",
        platform: Platform.OS,
      }).catch(() => undefined);
    }
  } catch (err) {
    console.warn("[partner-notifications] sync error:", err);
  }
}

export function PartnerNotificationBridge(): null {
  const registeredForUidRef = useRef<string | null>(null);
  const lastHandledResponseIdRef = useRef<string | null>(null);

  useEffect(() => {
    const subUser = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser?.uid && registeredForUidRef.current !== fbUser.uid) {
        registeredForUidRef.current = fbUser.uid;
        void syncPartnerPushTokensNow(fbUser.uid);
      } else if (!fbUser) {
        registeredForUidRef.current = null;
      }
    });

    if (Platform.OS === "web") {
      return () => subUser();
    }

    // Handle cold-start notification tap
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        const reqId = response?.notification?.request?.identifier;
        if (response && reqId && lastHandledResponseIdRef.current !== reqId) {
          lastHandledResponseIdRef.current = reqId;
          const data = (response.notification.request.content.data || {}) as Record<string, any>;
          setTimeout(() => resolveNotificationTarget(data), 350);
        }
      })
      .catch(() => undefined);

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const reqId = response?.notification?.request?.identifier;
      if (reqId && lastHandledResponseIdRef.current === reqId) return;
      if (reqId) lastHandledResponseIdRef.current = reqId;
      const data = (response.notification.request.content.data || {}) as Record<string, any>;
      resolveNotificationTarget(data);
    });

    return () => {
      subUser();
      responseSub.remove();
    };
  }, []);

  return null;
}

export function usePartnerNotifications() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [inboxItems, setInboxItems] = useState<PartnerInboxItem[]>([]);
  const [broadcastItems, setBroadcastItems] = useState<PartnerInboxItem[]>([]);
  const [readBroadcastIds, setReadBroadcastIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  const bootstrappedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      bootstrappedRef.current = false;
      seenIdsRef.current.clear();
      if (fbUser?.uid) {
        AsyncStorage.getItem(`${READ_BROADCAST_KEY_PREFIX}${fbUser.uid}`)
          .then((raw) => {
            if (!raw) return;
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) setReadBroadcastIds(new Set(arr.map(String)));
          })
          .catch(() => undefined);
      } else {
        setInboxItems([]);
        setBroadcastItems([]);
        setReadBroadcastIds(new Set());
      }
    });
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);

    const inboxQuery = query(
      collection(db, "technicians", user.uid, "notifications"),
      orderBy("createdAt", "desc"),
      limit(50),
    );

    const unsubInbox = onSnapshot(
      inboxQuery,
      (snap) => {
        const list: PartnerInboxItem[] = snap.docs.map((d) => {
          const data = d.data() || {};
          const createdAtMs = parseTimestampMs(data.createdAt);
          const rawEventType = String(data.eventType || data.type || "system");
          const rawSource = String(data.source || "").toLowerCase();
          return {
            id: d.id,
            source: rawSource === "admin" ? "admin" : rawEventType.toLowerCase() === "broadcast" ? "broadcast" : "inbox",
            type: classifyType(rawEventType),
            eventType: rawEventType,
            title: String(data.title || "Notification"),
            message: String(data.body || data.message || ""),
            timestamp: formatTimeAgo(createdAtMs),
            read: data.read === true,
            bookingId: data.bookingId ? String(data.bookingId) : null,
            link: data.link ? String(data.link) : null,
            createdAtMs,
          };
        });

        if (bootstrappedRef.current && Platform.OS !== "web") {
          for (const change of snap.docChanges()) {
            if (change.type === "added" && !seenIdsRef.current.has(change.doc.id)) {
              seenIdsRef.current.add(change.doc.id);
              const data = change.doc.data() || {};
              if (data.read !== true) {
                const isBookingAlert =
                  classifyType(String(data.eventType || data.type || "")) === "booking";
                void Notifications.scheduleNotificationAsync({
                  content: {
                    title: String(data.title || "Repair Series Update"),
                    body: String(data.body || data.message || ""),
                    sound: isBookingAlert ? "booking_alert.mp3" : "default",
                    data: {
                      bookingId: data.bookingId || undefined,
                      link: data.link || undefined,
                      eventType: data.eventType || undefined,
                    },
                  },
                  trigger: null,
                }).catch(() => undefined);
              }
            }
          }
        } else {
          snap.docs.forEach((d) => seenIdsRef.current.add(d.id));
          bootstrappedRef.current = true;
        }

        setInboxItems(list);
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );

    const broadcastQuery = query(
      collection(db, "broadcastNotifications"),
      orderBy("createdAt", "desc"),
      limit(15),
    );

    const unsubBroadcasts = onSnapshot(
      broadcastQuery,
      (snap) => {
        const list: PartnerInboxItem[] = snap.docs
          .filter((d) => {
            const aud = String(d.data()?.audience || "all").toLowerCase();
            return aud === "all" || aud === "partners";
          })
          .map((d) => {
            const data = d.data() || {};
            const createdAtMs = parseTimestampMs(data.createdAt);
            return {
              id: `bc_${d.id}`,
              source: "broadcast",
              type: "broadcast",
              eventType: "broadcast",
              title: String(data.title || "Announcement"),
              message: String(data.body || ""),
              timestamp: formatTimeAgo(createdAtMs),
              read: false,
              bookingId: null,
              link: null,
              createdAtMs,
            };
          });
        setBroadcastItems(list);
      },
      () => {},
    );

    return () => {
      unsubInbox();
      unsubBroadcasts();
    };
  }, [user?.uid]);

  const notifications = useMemo(() => {
    const inboxBroadcastKeys = new Set(
      inboxItems.map((n) => `${n.title}::${n.message}`),
    );
    const dedupedBroadcasts = broadcastItems
      .filter((b) => !inboxBroadcastKeys.has(`${b.title}::${b.message}`))
      .map((b) => ({
        ...b,
        read: readBroadcastIds.has(b.id),
      }));
    return [...inboxItems, ...dedupedBroadcasts].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [inboxItems, broadcastItems, readBroadcastIds]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const markRead = useCallback(
    async (item: PartnerInboxItem) => {
      if (!user?.uid || item.read) return;
      if (item.source === "broadcast" && item.id.startsWith("bc_")) {
        setReadBroadcastIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          void AsyncStorage.setItem(
            `${READ_BROADCAST_KEY_PREFIX}${user.uid}`,
            JSON.stringify(Array.from(next).slice(-100)),
          ).catch(() => undefined);
          return next;
        });
        return;
      }
      setInboxItems((prev) => prev.map((r) => (r.id === item.id ? { ...r, read: true } : r)));
      await updateDoc(doc(db, "technicians", user.uid, "notifications", item.id), {
        read: true,
        readAt: serverTimestamp(),
      }).catch(() => undefined);
    },
    [user?.uid],
  );

  const markAllRead = useCallback(async () => {
    if (!user?.uid) return;
    if (broadcastItems.length) {
      setReadBroadcastIds((prev) => {
        const next = new Set(prev);
        broadcastItems.forEach((b) => next.add(b.id));
        void AsyncStorage.setItem(
          `${READ_BROADCAST_KEY_PREFIX}${user.uid}`,
          JSON.stringify(Array.from(next).slice(-100)),
        ).catch(() => undefined);
        return next;
      });
    }
    const unread = inboxItems.filter((i) => !i.read);
    if (unread.length) {
      setInboxItems((prev) => prev.map((r) => ({ ...r, read: true })));
      const batch = writeBatch(db);
      unread.slice(0, 50).forEach((row) => {
        batch.update(doc(db, "technicians", user.uid, "notifications", row.id), {
          read: true,
          readAt: serverTimestamp(),
        });
      });
      await batch.commit().catch(() => undefined);
    }
  }, [user?.uid, inboxItems, broadcastItems]);

  return {
    notifications,
    unreadCount,
    loading,
    markRead,
    markAllRead,
  };
}
