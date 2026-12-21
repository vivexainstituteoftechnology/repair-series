"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getAuth, onAuthStateChanged, type User } from "firebase/auth";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseApp } from "@/lib/firebase/client";
import { getDb } from "@/lib/firebase/firestore";
import {
  getWebNotificationPermission,
  playSoftNotificationChime,
  registerCustomerWebPush,
  showBrowserNotification,
  subscribeForegroundWebPush,
  type WebPushStatus,
} from "@/lib/notifications/web-push";

export interface CustomerNotificationItem {
  id: string;
  source: "inbox" | "broadcast";
  title: string;
  body: string;
  type: string;
  eventType?: string;
  bookingId?: string | null;
  link?: string | null;
  read: boolean;
  createdAtMs: number;
}

export interface LiveToastNotification {
  id: string;
  title: string;
  body: string;
  link?: string | null;
}

interface NotificationContextValue {
  notifications: CustomerNotificationItem[];
  unreadCount: number;
  loading: boolean;
  activeToast: LiveToastNotification | null;
  dismissToast: () => void;
  markAsRead: (item: CustomerNotificationItem) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  permissionState: NotificationPermission | "unsupported";
  pushStatus: WebPushStatus | null;
  enableBrowserNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof (raw as { toMillis?: () => number }).toMillis === "function") {
    return (raw as { toMillis: () => number }).toMillis();
  }
  if (raw instanceof Date) return raw.getTime();
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

function readBroadcastStorageKey(uid: string): string {
  return `rs_read_broadcasts_${uid}`;
}

function loadReadBroadcastIds(uid: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(readBroadcastStorageKey(uid));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function persistReadBroadcastIds(uid: string, ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(readBroadcastStorageKey(uid), JSON.stringify(Array.from(ids).slice(-100)));
  } catch {
    // ignore
  }
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [inboxItems, setInboxItems] = useState<CustomerNotificationItem[]>([]);
  const [broadcastItems, setBroadcastItems] = useState<CustomerNotificationItem[]>([]);
  const [readBroadcastIds, setReadBroadcastIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [activeToast, setActiveToast] = useState<LiveToastNotification | null>(null);
  const [permissionState, setPermissionState] = useState<NotificationPermission | "unsupported">(
    "unsupported",
  );
  const [pushStatus, setPushStatus] = useState<WebPushStatus | null>(null);

  const inboxBootstrappedRef = useRef(false);
  const seenLiveIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((toast: LiveToastNotification) => {
    setActiveToast(toast);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setActiveToast(null);
    }, 6500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActiveToast(null);
  }, []);

  useEffect(() => {
    queueMicrotask(() => setPermissionState(getWebNotificationPermission()));
    const app = getFirebaseApp();
    if (!app) return;
    const auth = getAuth(app);
    return onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      inboxBootstrappedRef.current = false;
      seenLiveIdsRef.current.clear();
      if (fbUser?.uid) {
        setReadBroadcastIds(loadReadBroadcastIds(fbUser.uid));
      } else {
        setInboxItems([]);
        setBroadcastItems([]);
        setReadBroadcastIds(new Set());
      }
    });
  }, []);

  // Auto-sync Web Push if user previously granted browser notification permission
  useEffect(() => {
    if (!user) return;
    let active = true;
    const sync = async () => {
      const perm = getWebNotificationPermission();
      setPermissionState(perm);
      if (perm !== "granted") return;
      const idToken = await user.getIdToken().catch(() => "");
      if (!idToken || !active) return;
      const res = await registerCustomerWebPush({
        uid: user.uid,
        idToken,
        promptPermission: false,
      });
      if (active) setPushStatus(res.status);
    };
    void sync();

    let unsubFg: (() => void) | undefined;
    void subscribeForegroundWebPush((payload) => {
      const id = `fg_${Date.now()}`;
      showToast({
        id,
        title: payload.title,
        body: payload.body,
        link: payload.link || (payload.data?.bookingId ? `/dashboard/bookings?bookingId=${encodeURIComponent(payload.data.bookingId)}` : null),
      });
      playSoftNotificationChime();
    }).then((unsub) => {
      unsubFg = unsub;
    });

    return () => {
      active = false;
      if (unsubFg) unsubFg();
    };
  }, [user, showToast]);

  // Real-time customer notifications inbox + broadcasts listener
  useEffect(() => {
    if (!user?.uid) return;
    const db = getDb();
    if (!db) return;
    queueMicrotask(() => setLoading(true));

    const inboxQuery = query(
      collection(db, "customers", user.uid, "notifications"),
      orderBy("createdAt", "desc"),
      limit(40),
    );

    const unsubInbox = onSnapshot(
      inboxQuery,
      (snap) => {
        const mapped: CustomerNotificationItem[] = snap.docs.map((d) => {
          const data = d.data() || {};
          const bookingId = data.bookingId ? String(data.bookingId) : null;
          return {
            id: d.id,
            source: "inbox",
            title: String(data.title || "Repair Series Update"),
            body: String(data.body || data.message || ""),
            type: String(data.type || data.eventType || "booking"),
            eventType: data.eventType ? String(data.eventType) : undefined,
            bookingId,
            link: data.link
              ? String(data.link)
              : bookingId
                ? `/dashboard/bookings?bookingId=${encodeURIComponent(bookingId)}`
                : "/dashboard/bookings",
            read: data.read === true,
            createdAtMs: parseTimestampMs(data.createdAt),
          };
        });

        if (inboxBootstrappedRef.current) {
          for (const change of snap.docChanges()) {
            if (change.type === "added" && !seenLiveIdsRef.current.has(change.doc.id)) {
              seenLiveIdsRef.current.add(change.doc.id);
              const d = change.doc.data() || {};
              if (d.read !== true) {
                const bookingId = d.bookingId ? String(d.bookingId) : null;
                const link = d.link
                  ? String(d.link)
                  : bookingId
                    ? `/dashboard/bookings?bookingId=${encodeURIComponent(bookingId)}`
                    : "/dashboard/bookings";
                const title = String(d.title || "Repair Series Update");
                const body = String(d.body || d.message || "");
                showToast({ id: change.doc.id, title, body, link });
                playSoftNotificationChime();
                if (typeof document !== "undefined" && document.hidden) {
                  void showBrowserNotification({ title, body, link, tag: change.doc.id });
                }
              }
            }
          }
        } else {
          snap.docs.forEach((d) => seenLiveIdsRef.current.add(d.id));
          inboxBootstrappedRef.current = true;
        }

        setInboxItems(mapped);
        setLoading(false);
      },
      (err) => {
        console.warn("[notifications] inbox listener error:", err.message);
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
        const list: CustomerNotificationItem[] = snap.docs
          .filter((d) => {
            const aud = String(d.data()?.audience || "all").toLowerCase();
            return aud === "all" || aud === "customers";
          })
          .map((d) => {
            const data = d.data() || {};
            return {
              id: `bc_${d.id}`,
              source: "broadcast",
              title: String(data.title || "Announcement"),
              body: String(data.body || ""),
              type: "broadcast",
              bookingId: null,
              link: data.link ? String(data.link) : "/services",
              read: false,
              createdAtMs: parseTimestampMs(data.createdAt),
            };
          });
        setBroadcastItems(list);
      },
      () => {
        // Non-fatal if rules not deployed yet
      },
    );

    return () => {
      unsubInbox();
      unsubBroadcasts();
    };
  }, [user?.uid, showToast]);

  const notifications = useMemo(() => {
    const inboxBroadcastIds = new Set(
      inboxItems.filter((n) => n.eventType === "broadcast").map((n) => n.title + "::" + n.body),
    );
    const mergedBroadcasts = broadcastItems
      .filter((b) => !inboxBroadcastIds.has(b.title + "::" + b.body))
      .map((b) => ({
        ...b,
        read: readBroadcastIds.has(b.id),
      }));
    return [...inboxItems, ...mergedBroadcasts].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [inboxItems, broadcastItems, readBroadcastIds]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const uid = user?.uid || "";

  const markAsRead = useCallback(
    async (item: CustomerNotificationItem) => {
      if (!uid || item.read) return;
      if (item.source === "broadcast") {
        setReadBroadcastIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          persistReadBroadcastIds(uid, next);
          return next;
        });
        return;
      }
      setInboxItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, read: true } : row)),
      );
      try {
        const db = getDb();
        if (!db) return;
        await updateDoc(doc(db, "customers", uid, "notifications", item.id), {
          read: true,
          readAt: serverTimestamp(),
        });
      } catch {
        // ignore optimistic failure
      }
    },
    [uid],
  );

  const markAllAsRead = useCallback(async () => {
    if (!uid) return;
    const unreadInbox = inboxItems.filter((i) => !i.read);
    const unreadBroadcasts = broadcastItems.map((b) => b.id);

    if (unreadBroadcasts.length) {
      setReadBroadcastIds((prev) => {
        const next = new Set(prev);
        unreadBroadcasts.forEach((id) => next.add(id));
        persistReadBroadcastIds(uid, next);
        return next;
      });
    }

    if (unreadInbox.length) {
      setInboxItems((prev) => prev.map((row) => ({ ...row, read: true })));
      try {
        const db = getDb();
        if (!db) return;
        const batch = writeBatch(db);
        unreadInbox.slice(0, 50).forEach((row) => {
          batch.update(doc(db, "customers", uid, "notifications", row.id), {
            read: true,
            readAt: serverTimestamp(),
          });
        });
        await batch.commit();
      } catch {
        // ignore
      }
    }
  }, [uid, inboxItems, broadcastItems]);

  const enableBrowserNotifications = useCallback(async () => {
    if (!user) return;
    const idToken = await user.getIdToken().catch(() => "");
    if (!idToken) return;
    const res = await registerCustomerWebPush({
      uid: user.uid,
      idToken,
      promptPermission: true,
    });
    setPermissionState(getWebNotificationPermission());
    setPushStatus(res.status);
    if (res.status === "granted" || res.status === "vapid_missing") {
      showToast({
        id: `perm_${Date.now()}`,
        title: "Alerts Enabled",
        body: "You will receive live booking and partner arrival updates.",
        link: "/dashboard/bookings",
      });
    }
  }, [user, showToast]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      loading,
      activeToast,
      dismissToast,
      markAsRead,
      markAllAsRead,
      permissionState,
      pushStatus,
      enableBrowserNotifications,
    }),
    [
      notifications,
      unreadCount,
      loading,
      activeToast,
      dismissToast,
      markAsRead,
      markAllAsRead,
      permissionState,
      pushStatus,
      enableBrowserNotifications,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useCustomerNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error("useCustomerNotifications must be used inside NotificationProvider");
  }
  return ctx;
}
