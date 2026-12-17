"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellRing, CheckCheck, X } from "lucide-react";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { getFirebaseApp } from "@/lib/firebase/client";
import {
  useCustomerNotifications,
  type CustomerNotificationItem,
} from "@/context/notification-context";

type HeaderNotificationBellProps = {
  variant?: "default" | "onTheme";
  className?: string;
};

function formatRelativeTime(ms: number): string {
  if (!ms) return "Just now";
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function HeaderNotificationBell({
  variant = "default",
  className = "",
}: HeaderNotificationBellProps) {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const {
    notifications,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
    permissionState,
    enableBrowserNotifications,
  } = useCustomerNotifications();

  useEffect(() => {
    const app = getFirebaseApp();
    if (!app) return;
    const auth = getAuth(app);
    return onAuthStateChanged(auth, (fbUser) => {
      setSignedIn(Boolean(fbUser?.uid));
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  if (!signedIn) return null;

  const isTheme = variant === "onTheme";

  const handleItemClick = async (item: CustomerNotificationItem) => {
    setOpen(false);
    await markAsRead(item);
    if (item.link) {
      router.push(item.link);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications, ${unreadCount} unread`}
        className={`relative flex size-10 items-center justify-center rounded-full border transition-all cursor-pointer active:scale-95 ${
          isTheme
            ? "border-white/30 bg-white text-slate-900 shadow-xs hover:bg-slate-50"
            : "border-slate-200/90 bg-white/95 backdrop-blur-md text-slate-800 shadow-xs hover:bg-white"
        } ${className}`}
      >
        <Bell className="size-5" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#C45508] px-1 text-[10px] font-black text-white shadow-xs border-2 border-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          className="fixed inset-x-3 top-16 z-50 md:absolute md:inset-x-auto md:right-0 md:top-12 md:w-[360px] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50/70">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Notifications</h3>
              <p className="text-[11px] font-medium text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAllAsRead()}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#C45508] hover:bg-orange-50 transition-colors"
                >
                  <CheckCheck className="size-3.5" />
                  Read all
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {permissionState === "default" ? (
            <div className="flex items-center justify-between gap-2 border-b border-orange-100 bg-orange-50/80 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <BellRing className="size-4 shrink-0 text-[#C45508]" />
                <span>Turn on alerts for technician arrival & updates.</span>
              </div>
              <button
                type="button"
                onClick={() => void enableBrowserNotifications()}
                className="shrink-0 rounded-lg bg-[#C45508] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#a94605]"
              >
                Enable
              </button>
            </div>
          ) : null}

          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {loading && !notifications.length ? (
              <div className="p-6 text-center text-xs font-medium text-slate-500">
                Loading notifications...
              </div>
            ) : !notifications.length ? (
              <div className="p-7 text-center">
                <Bell className="mx-auto size-7 text-slate-300" />
                <p className="mt-2 text-xs font-semibold text-slate-700">No notifications yet</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Booking confirmations, partner updates, and offers will appear here.
                </p>
              </div>
            ) : (
              notifications.slice(0, 25).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleItemClick(item)}
                  className={`w-full text-left px-4 py-3 transition-colors hover:bg-slate-50 flex items-start gap-3 ${
                    !item.read ? "bg-orange-50/40" : "bg-white"
                  }`}
                >
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      !item.read ? "bg-[#C45508]" : "bg-transparent"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {item.title}
                      </p>
                      <span className="shrink-0 text-[10px] font-medium text-slate-400">
                        {formatRelativeTime(item.createdAtMs)}
                      </span>
                    </div>
                    {item.body ? (
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                        {item.body}
                      </p>
                    ) : null}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function NotificationLiveToast() {
  const router = useRouter();
  const { activeToast, dismissToast } = useCustomerNotifications();

  if (!activeToast) return null;

  return (
    <div
      className="fixed inset-x-3 top-[max(4.5rem,env(safe-area-inset-top))] md:inset-x-auto md:right-5 md:top-20 z-[70] md:w-[360px] animate-in fade-in slide-in-from-top-3 duration-200"
      role="status"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-orange-200 bg-white p-3.5 shadow-xl">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-[#C45508]">
          <BellRing className="size-4" />
        </div>
        <button
          type="button"
          onClick={() => {
            const target = activeToast.link || "/dashboard/bookings";
            dismissToast();
            router.push(target);
          }}
          className="min-w-0 flex-1 text-left"
        >
          <p className="text-xs font-extrabold text-slate-900 line-clamp-1">
            {activeToast.title}
          </p>
          {activeToast.body ? (
            <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
              {activeToast.body}
            </p>
          ) : null}
        </button>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss notification"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
