"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  formatCustomerCallLockedMessage,
  useServerCallGate,
} from "@/hooks/use-server-call-gate";
import { useRegisterOverlay } from "@/lib/navigation/overlay-stack";
import { getDb } from "@/lib/firebase/firestore";
import type { BookingDoc } from "@/lib/booking/types";

type ChatMessage = {
  id: string;
  senderId: string;
  senderRole: "customer" | "technician" | "admin";
  type: "text" | "image";
  text?: string;
  imageUrl?: string;
  createdAt?: { toDate?: () => Date } | string | null;
};

type ChatLauncherProps = {
  bookingId?: string;
  booking?: BookingDoc | null;
  mode?: "booking" | "customer_support";
  label?: string;
  counterpartyName?: string;
  disabled?: boolean;
};

function isPermissionDenied(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || "").toLowerCase();
  const msg = String((err as { message?: string })?.message || "").toLowerCase();
  return code.includes("permission-denied") || msg.includes("insufficient permissions");
}

export function BookingChatLauncher({
  bookingId,
  booking,
  mode = "booking",
  label,
  counterpartyName,
  disabled = false,
}: ChatLauncherProps) {
  const { user, customer } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [useServerFallback, setUseServerFallback] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const callGate = useServerCallGate(mode === "booking" ? booking : null);

  useRegisterOverlay(open, () => setOpen(false));

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const convId =
    mode === "booking" && bookingId
      ? `booking_${bookingId}`
      : user?.uid
        ? `customer_support_${user.uid}`
        : "";

  const fetchViaApi = useCallback(async () => {
    if (!user || !convId) return;
    const token = await user.getIdToken();
    const qs = new URLSearchParams({ convId });
    if (bookingId) qs.set("bookingId", bookingId);
    const res = await fetch(`/api/support-chat/messages?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      messages?: ChatMessage[];
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || "Could not load chat messages.");
    setMessages(Array.isArray(data.messages) ? data.messages : []);
    setLoading(false);
    setError(null);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
  }, [user, convId, bookingId]);

  useEffect(() => {
    if (!open || !user || !convId) return;

    let cancelled = false;
    let unsub: (() => void) | null = null;
    let pollTimer: number | null = null;

    const startApiFallback = async () => {
      if (cancelled) return;
      setUseServerFallback(true);
      try {
        await fetchViaApi();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not open chat.");
          setLoading(false);
        }
        return;
      }
      pollTimer = window.setInterval(() => {
        if (!cancelled) void fetchViaApi().catch(() => {});
      }, 4500);
    };

    const init = async () => {
      setLoading(true);
      setError(null);
      if (useServerFallback) {
        await startApiFallback();
        return;
      }
      try {
        const db = getDb();
        if (!db) {
          await startApiFallback();
          return;
        }
        const convRef = doc(db, "supportConversations", convId);
        const snap = await getDoc(convRef);
        const participantIds = new Set<string>([user.uid]);

        if (mode === "booking" && bookingId) {
          const bookingSnap = await getDoc(doc(db, "bookings", bookingId)).catch(() => null);
          const bData = bookingSnap?.exists()
            ? (bookingSnap.data() as Record<string, unknown>)
            : null;
          if (bData?.customerId) participantIds.add(String(bData.customerId));
          if (bData?.technicianId) participantIds.add(String(bData.technicianId));
        }

        if (!snap.exists()) {
          await setDoc(convRef, {
            type: mode === "booking" ? "booking" : "customer_support",
            ...(bookingId ? { bookingId } : {}),
            userId: user.uid,
            userRole: "customer",
            userName: String(customer?.name || user.displayName || "Customer"),
            participantIds: Array.from(participantIds),
            status: "open",
            lastMessageText: "",
            lastMessageType: "text",
            lastMessageAt: serverTimestamp(),
            unreadByUser: 0,
            unreadByAdmin: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(convRef, { unreadByUser: 0 }).catch(() => {});
        }

        if (cancelled) return;
        const msgQuery = query(
          collection(db, "supportConversations", convId, "messages"),
          orderBy("createdAt", "asc"),
        );
        unsub = onSnapshot(
          msgQuery,
          (msgSnap) => {
            const rows: ChatMessage[] = msgSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ChatMessage, "id">),
            }));
            setMessages(rows);
            setLoading(false);
            setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 60);
          },
          (err) => {
            if (isPermissionDenied(err)) {
              void startApiFallback();
            } else {
              setError(err?.message || "Could not load chat messages.");
              setLoading(false);
            }
          },
        );
      } catch (err) {
        if (isPermissionDenied(err)) {
          await startApiFallback();
        } else if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not open chat.");
          setLoading(false);
        }
      }
    };

    void init();
    return () => {
      cancelled = true;
      unsub?.();
      if (pollTimer != null) window.clearInterval(pollTimer);
    };
  }, [open, user, convId, mode, bookingId, customer?.name, retryTick, useServerFallback, fetchViaApi]);

  const sendViaApi = async (payload: { type: "text" | "image"; text?: string; imageUrl?: string }) => {
    if (!user || !convId) return;
    const token = await user.getIdToken();
    const res = await fetch("/api/support-chat/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        convId,
        convType: mode === "booking" ? "booking" : "customer_support",
        bookingId,
        userName: String(customer?.name || user.displayName || "Customer"),
        type: payload.type,
        text: payload.text,
        imageUrl: payload.imageUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error || "Message failed to send.");
    await fetchViaApi();
  };

  const sendMessage = async (payload: { type: "text" | "image"; text?: string; imageUrl?: string }) => {
    if (!user || !convId) return;
    const textVal = String(payload.text || "").trim().slice(0, 4000);
    if (payload.type === "text" && !textVal) return;

    setSending(true);
    setError(null);
    try {
      if (useServerFallback) {
        await sendViaApi({ ...payload, text: textVal });
      } else {
        const db = getDb();
        if (!db) {
          await sendViaApi({ ...payload, text: textVal });
        } else {
          try {
            const convRef = doc(db, "supportConversations", convId);
            await addDoc(collection(db, "supportConversations", convId, "messages"), {
              senderId: user.uid,
              senderRole: "customer",
              type: payload.type,
              text: payload.type === "text" ? textVal : "",
              ...(payload.imageUrl ? { imageUrl: payload.imageUrl } : {}),
              readBy: [user.uid],
              createdAt: serverTimestamp(),
            });
            await updateDoc(convRef, {
              lastMessageText: payload.type === "image" ? "📷 Photo" : textVal.slice(0, 120),
              lastMessageType: payload.type,
              lastMessageAt: serverTimestamp(),
              unreadByAdmin: increment(1),
              status: "open",
              updatedAt: serverTimestamp(),
            });
          } catch (innerErr) {
            if (isPermissionDenied(innerErr)) {
              setUseServerFallback(true);
              await sendViaApi({ ...payload, text: textVal });
            } else {
              throw innerErr;
            }
          }
        }
      }
      if (payload.type === "text") setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed to send. Retry.");
    } finally {
      setSending(false);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user || !convId) return;
    setUploading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const form = new FormData();
      form.append("file", file);
      form.append("conversationId", convId);
      const res = await fetch("/api/support-chat/upload-image", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as { imageUrl?: string; error?: string };
      if (!res.ok || !data.imageUrl) {
        throw new Error(data.error || "Image upload failed.");
      }
      await sendMessage({ type: "image", imageUrl: data.imageUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload photo.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant={mode === "booking" ? "default" : "outline"}
        disabled={disabled}
        onClick={() => {
          if (!user) {
            setError("Please sign in first to open Help & Support chat.");
          }
          setOpen(true);
        }}
        className="rounded-full gap-2"
      >
        <MessageCircle className="size-4" />
        <span>
          {label ||
            (mode === "booking"
              ? counterpartyName
                ? `Chat with ${counterpartyName}`
                : "Chat with Partner"
              : "Help & Support Chat")}
        </span>
      </Button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[9990] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
              <div className="relative z-[9995] flex h-[86vh] sm:h-[640px] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-[#F8F6F4]">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle className="size-4.5 shrink-0 text-[#C45508]" />
                <span className="truncate text-sm font-bold text-slate-900">
                  {mode === "booking"
                    ? `Booking Chat${bookingId ? ` · #${bookingId.slice(-6)}` : ""}`
                    : "Help & Support"}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {mode === "booking" && bookingId && !disabled ? (
                  <button
                    type="button"
                    disabled={callGate.checkingCall}
                    onClick={() => {
                      setCallNotice(null);
                      if (!callGate.eligible) {
                        setCallNotice(
                          formatCustomerCallLockedMessage(callGate.unlockAtLabel, callGate.reason),
                        );
                        return;
                      }
                      void callGate.placeVerifiedCall(bookingId, (msg) => setCallNotice(msg));
                    }}
                    className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition active:scale-95 ${
                      callGate.eligible
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-slate-200 bg-slate-100 text-slate-500"
                    }`}
                    aria-label={callGate.eligible ? "Call partner" : "Call locked"}
                  >
                    {callGate.checkingCall ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : callGate.eligible ? (
                      <Phone className="size-3.5" />
                    ) : (
                      <Lock className="size-3" />
                    )}
                    <span>{callGate.eligible ? "Call" : callGate.unlockAtLabel ? `@ ${callGate.unlockAtLabel}` : "Locked"}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200/70 transition active:scale-95"
                  aria-label="Close chat"
                >
                  <X className="size-4.5" />
                </button>
              </div>
            </div>

            {callNotice ? (
              <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
                {callNotice}
              </div>
            ) : null}

            <div className="flex-1 overflow-y-auto bg-slate-50/70 p-4 space-y-2.5">
              {!user ? (
                <div className="py-12 text-center text-sm font-medium text-slate-600">
                  Please sign in to start a conversation with Repair Series.
                </div>
              ) : loading ? (
                <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="size-4 animate-spin text-[#C45508]" />
                  <span>Loading conversation…</span>
                </div>
              ) : error && messages.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm font-medium text-rose-700">{error}</p>
                  <button
                    type="button"
                    onClick={() => setRetryTick((t) => t + 1)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                  >
                    <RefreshCw className="size-3.5" />
                    Retry
                  </button>
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-xs font-medium text-slate-500">
                  Send a message below — our team or assigned partner will reply shortly.
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === user.uid;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${mine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-2xs ${
                          mine
                            ? "bg-[#C45508] text-white rounded-br-sm"
                            : "bg-white text-slate-900 border border-slate-200 rounded-bl-sm"
                        }`}
                      >
                        {!mine ? (
                          <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {m.senderRole === "admin" ? "Support" : "Partner"}
                          </p>
                        ) : null}
                        {m.type === "image" && m.imageUrl ? (
                          <img
                            src={m.imageUrl}
                            alt="Chat attachment"
                            loading="lazy"
                            className="max-h-56 w-auto rounded-xl object-cover"
                          />
                        ) : (
                          <p className="whitespace-pre-wrap break-words leading-snug">{m.text}</p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {error && messages.length > 0 ? (
              <div className="border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-700">
                {error}
              </div>
            ) : null}

            {user ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage({ type: "text", text: draft });
                }}
                className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={handleImagePick}
                />
                <button
                  type="button"
                  disabled={uploading || sending}
                  onClick={() => fileRef.current?.click()}
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 active:scale-95 disabled:opacity-50"
                  aria-label="Attach photo"
                >
                  {uploading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ImagePlus className="size-4" />
                  )}
                </button>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={4000}
                  placeholder="Type your message…"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 outline-none focus:border-[#C45508] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#C45508] text-white transition active:scale-95 hover:bg-[#9A4206] disabled:opacity-45"
                  aria-label="Send message"
                >
                  {sending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                </button>
              </form>
            ) : null}
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
