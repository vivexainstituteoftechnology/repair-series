"use client";

import { useEffect, useRef, useState } from "react";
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
  MessageCircle,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { getDb } from "@/lib/firebase/firestore";
import { nativeSafeFetch } from "@/lib/capacitor-api";

type ChatMessage = {
  id: string;
  senderId: string;
  senderRole: "customer" | "technician" | "admin";
  type: "text" | "image";
  text?: string;
  imageUrl?: string;
  createdAt?: { toDate?: () => Date } | null;
};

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
  const { user, customer } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const convId =
    mode === "booking" && bookingId
      ? `booking_${bookingId}`
      : user?.uid
        ? `customer_support_${user.uid}`
        : "";

  useEffect(() => {
    if (!open || !user || !convId) return;

    let cancelled = false;
    let unsub: (() => void) | null = null;

    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        const db = getDb();
        if (!db) {
          throw new Error("Chat service is unavailable right now.");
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
            setError(err?.message || "Could not load chat messages.");
            setLoading(false);
          },
        );
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not open chat.");
          setLoading(false);
        }
      }
    };

    void init();
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [open, user, convId, mode, bookingId, customer?.name, retryTick]);

  const sendMessage = async (payload: { type: "text" | "image"; text?: string; imageUrl?: string }) => {
    if (!user || !convId) return;
    const db = getDb();
    if (!db) return;
    const convRef = doc(db, "supportConversations", convId);
    const textVal = String(payload.text || "").trim().slice(0, 4000);
    if (payload.type === "text" && !textVal) return;

    setSending(true);
    setError(null);
    try {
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
        lastMessageText: payload.type === "image" ? "ðŸ“· Photo" : textVal.slice(0, 120),
        lastMessageType: payload.type,
        lastMessageAt: serverTimestamp(),
        unreadByAdmin: increment(1),
        status: "open",
        updatedAt: serverTimestamp(),
      });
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
      const res = await nativeSafeFetch("/api/support-chat/upload-image", {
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

      {open ? (
        <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="relative flex h-[86vh] sm:h-[640px] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-[#F8F6F4]">
              <div className="flex items-center gap-2 min-w-0">
                <MessageCircle className="size-4.5 shrink-0 text-[#C45508]" />
                <span className="truncate text-sm font-bold text-slate-900">
                  {mode === "booking"
                    ? `Booking Chat${bookingId ? ` Â· #${bookingId.slice(-6)}` : ""}`
                    : "Help & Support"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1.5 text-slate-500 hover:bg-slate-200/70 transition active:scale-95"
                aria-label="Close chat"
              >
                <X className="size-4.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-slate-50/70 p-4 space-y-2.5">
              {!user ? (
                <div className="py-12 text-center text-sm font-medium text-slate-600">
                  Please sign in to start a conversation with Repair Series.
                </div>
              ) : loading ? (
                <div className="flex h-full items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="size-4 animate-spin text-[#C45508]" />
                  <span>Loading conversationâ€¦</span>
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
                  Send a message below â€” our team or assigned partner will reply shortly.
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
                  placeholder="Type your messageâ€¦"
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
        </div>
      ) : null}
    </>
  );
}

