"use client";

import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Network } from "@capacitor/network";
import { Loader2, MessageCircle, ShieldCheck, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { nativeSafeFetch } from "@/lib/capacitor-api";

type ChatLauncherProps = {
  bookingId?: string;
  mode?: "booking" | "customer_support";
  label?: string;
  counterpartyName?: string;
  disabled?: boolean;
};

export function BookingChatLauncher({
  bookingId,
  mode = "booking",
  label,
  counterpartyName,
  disabled = false,
}: ChatLauncherProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);

  useRegisterOverlay(open, () => setOpen(false));

  const openChat = async () => {
    if (disabled) return;
    setError(null);

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setError("You're currently offline. Connect to the internet to open live chat.");
      setOpen(true);
      return;
    }

    if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
      try {
        const net = await Network.getStatus();
        if (!net.connected) {
          setError("You're currently offline. Connect to the internet to open live chat.");
          setOpen(true);
          return;
        }
      } catch {}
    }

    if (!user) {
      setError("Please sign in first to open encrypted chat & support.");
      setOpen(true);
      return;
    }

    setOpen(true);
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await nativeSafeFetch("/api/chat/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(bookingId ? { bookingId } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        chatOrigin?: string;
        assertion?: string;
        error?: string;
      };
      if (!res.ok || !data.chatOrigin || !data.assertion) {
        throw new Error(
          data.error ||
            "Live Chat service is not configured yet. Please use phone or email support meanwhile.",
        );
      }
      const qs = new URLSearchParams({
        sso: data.assertion,
        embedded: "1",
        type: mode,
      });
      if (bookingId) qs.set("bookingId", bookingId);
      setIframeUrl(`${data.chatOrigin}/embed?${qs.toString()}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Live chat temporarily unavailable. Please try again.",
      );
      setIframeUrl(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant={mode === "booking" ? "default" : "outline"}
        disabled={disabled}
        onClick={() => void openChat()}
        className="rounded-full gap-2"
      >
        <MessageCircle className="size-4" />
        <span>
          {label ||
            (mode === "booking"
              ? counterpartyName
                ? `Chat with ${counterpartyName}`
                : "Chat with Partner"
              : "Live Support Chat")}
        </span>
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="relative flex h-[90vh] sm:h-[680px] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-[#F8F6F4]">
              <div className="flex items-center gap-2">
                <MessageCircle className="size-4.5 text-[#C45508]" />
                <span className="text-sm font-bold text-slate-900">
                  {mode === "booking"
                    ? `Booking Chat${bookingId ? ` · #${bookingId}` : ""}`
                    : "Repair Series Customer Support"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200"
              >
                <X className="size-4.5" />
              </button>
            </div>

            <div className="flex-1 bg-white">
              {loading ? (
                <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-600">
                  <Loader2 className="size-5 animate-spin text-[#C45508]" />
                  <span>Establishing secure chat session...</span>
                </div>
              ) : error ? (
                <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                  <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-[#FDE7DD] text-[#C45508]">
                    {typeof navigator !== "undefined" && navigator.onLine === false ? (
                      <WifiOff className="size-6" />
                    ) : (
                      <ShieldCheck className="size-6" />
                    )}
                  </div>
                  <p className="max-w-md text-sm font-medium text-slate-700 leading-relaxed">
                    {error}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOpen(false)}
                    className="mt-5 rounded-full"
                  >
                    Close
                  </Button>
                </div>
              ) : iframeUrl ? (
                <iframe
                  src={iframeUrl}
                  title="Repair Series Live Chat"
                  allow="microphone; camera; geolocation"
                  className="size-full border-0"
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
