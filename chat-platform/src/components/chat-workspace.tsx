"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signInWithCustomToken, type User } from "firebase/auth";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Mic,
  Pause,
  Phone,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Square,
  UserCheck,
  X,
} from "lucide-react";
import { getChatClientAuth, getChatClientDb } from "@/lib/firebase-client";
import {
  CUSTOMER_SUPPORT_CATEGORIES,
  PARTNER_SUPPORT_CATEGORIES,
} from "@/lib/categories";
import type {
  ChatPresenceDoc,
  ChatRole,
  ConversationDoc,
  MessageDoc,
  TicketStatus,
} from "@/lib/types";

type Props = {
  ssoAssertion?: string;
  initialBookingId?: string;
  initialType?: "booking" | "customer_support" | "partner_support";
  initialCategory?: string;
  embedded?: boolean;
  supportConsole?: boolean;
};

type LocalFailedMsg = {
  clientMessageId: string;
  type: "text" | "location";
  text?: string;
  location?: { lat: number; lng: number; address?: string };
  error: string;
  createdAt: number;
};

function formatMsgTime(ts?: number): string {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function statusPillClass(status: TicketStatus): string {
  switch (status) {
    case "resolved":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "closed":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "assigned":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "waiting":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-orange-50 text-[#9A4206] border-orange-200";
  }
}

function createClientMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createVoiceFilename(ext: string): string {
  return `voice-${Date.now()}.${ext}`;
}

export function ChatWorkspace({
  ssoAssertion,
  initialBookingId,
  initialType,
  initialCategory,
  embedded = false,
  supportConsole = false,
}: Props) {
  const [chatUser, setChatUser] = useState<User | null>(null);
  const [callerRole, setCallerRole] = useState<ChatRole>("customer");
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [healthInfo, setHealthInfo] = useState<{
    firebaseConfigured: boolean;
    ssoConfigured: boolean;
    cloudinaryConfigured: boolean;
  } | null>(null);

  const [conversations, setConversations] = useState<ConversationDoc[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [messages, setMessages] = useState<MessageDoc[]>([]);
  const [presenceList, setPresenceList] = useState<ChatPresenceDoc[]>([]);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [filterType, setFilterType] = useState<"all" | "booking" | "customer_support" | "partner_support">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [textInput, setTextInput] = useState("");
  const [sending, setSending] = useState(false);
  const [failedQueue, setFailedQueue] = useState<LocalFailedMsg[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  // Category modal for new support ticket
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory || "");
  const [creatingTicket, setCreatingTicket] = useState(false);

  // Image staging + progress + lightbox
  const [stagedImage, setStagedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Voice recording & playback
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Call & location state
  const [calling, setCalling] = useState(false);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId],
  );

  const authFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const auth = getChatClientAuth();
      const token = await auth?.currentUser?.getIdToken();
      const headers = new Headers(init?.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      if (!headers.has("Content-Type") && !(init?.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
      }
      return fetch(url, { ...init, headers });
    },
    [],
  );

  // Health + SSO exchange on mount
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const healthRes = await fetch("/api/health").then((r) => r.json()).catch(() => null);
        if (!cancelled && healthRes) setHealthInfo(healthRes);

        const chatAuth = getChatClientAuth();
        if (ssoAssertion) {
          const res = await fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ assertion: ssoAssertion }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.customToken) {
            throw new Error(data.error || "Could not authenticate chat session.");
          }
          if (!chatAuth) {
            throw new Error(
              "Chat Firebase web config (NEXT_PUBLIC_CHAT_FIREBASE_*) is not set yet.",
            );
          }
          const cred = await signInWithCustomToken(chatAuth, data.customToken);
          if (!cancelled) {
            setChatUser(cred.user);
            setCallerRole((data.role as ChatRole) || "customer");
            if (data.syncedConversationId) {
              setActiveId(data.syncedConversationId);
            }
            setAuthReady(true);
          }
          return;
        }

        if (chatAuth?.currentUser) {
          const idTokenRes = await chatAuth.currentUser.getIdTokenResult();
          if (!cancelled) {
            setChatUser(chatAuth.currentUser);
            setCallerRole((idTokenRes.claims?.role as ChatRole) || "customer");
            setAuthReady(true);
          }
          return;
        }

        if (!cancelled) {
          setAuthReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : "Chat initialization failed.");
          setAuthReady(true);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [ssoAssertion]);

  const loadConversations = useCallback(async () => {
    if (!chatUser) return;
    try {
      const qs = new URLSearchParams();
      if (supportConsole) qs.set("scope", "support_console");
      if (initialBookingId && !activeId) qs.set("bookingId", initialBookingId);
      const res = await authFetch(`/api/conversations?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to load chats.");
      const list = Array.isArray(data.conversations) ? (data.conversations as ConversationDoc[]) : [];
      setConversations(list);
      if (!activeId && list.length > 0) {
        if (initialBookingId) {
          const match = list.find((c) => c.bookingId === initialBookingId);
          setActiveId(match ? match.id : list[0].id);
        } else {
          setActiveId(list[0].id);
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not load conversations.");
    }
  }, [chatUser, supportConsole, initialBookingId, activeId, authFetch]);

  useEffect(() => {
    if (!chatUser) return;
    let cancelled = false;
    async function syncList() {
      try {
        const qs = new URLSearchParams();
        if (supportConsole) qs.set("scope", "support_console");
        if (initialBookingId && !activeId) qs.set("bookingId", initialBookingId);
        const res = await authFetch(`/api/conversations?${qs.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) throw new Error(data.error || "Failed to load chats.");
        const list = Array.isArray(data.conversations) ? (data.conversations as ConversationDoc[]) : [];
        setConversations(list);
        if (!activeId && list.length > 0) {
          if (initialBookingId) {
            const match = list.find((c) => c.bookingId === initialBookingId);
            setActiveId(match ? match.id : list[0].id);
          } else {
            setActiveId(list[0].id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setActionError(err instanceof Error ? err.message : "Could not load conversations.");
        }
      }
    }
    void syncList();
    return () => {
      cancelled = true;
    };
  }, [chatUser, supportConsole, initialBookingId, activeId, authFetch]);

  // Real-time Firestore listener for active messages + fallback fetch
  useEffect(() => {
    if (!chatUser || !activeId) {
      return;
    }

    let unsubMsgs: (() => void) | undefined;
    let unsubPres: (() => void) | undefined;
    const db = getChatClientDb();

    const fetchInitialMessages = async () => {
      try {
        const res = await authFetch(`/api/conversations/${encodeURIComponent(activeId)}/messages?limit=40`);
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.messages)) {
          setMessages(data.messages);
          setHasMoreHistory(Boolean(data.hasMore));
          setPresenceList(Array.isArray(data.presence) ? data.presence : []);
          void authFetch(`/api/conversations/${encodeURIComponent(activeId)}/read`, {
            method: "POST",
          }).catch(() => {});
        } else if (res.status === 403) {
          setActionError(data.error || "Access revoked for this conversation.");
        }
      } catch {
        // Fallback silently; realtime listener below may still receive messages
      }
    };

    void fetchInitialMessages();

    if (db) {
      const msgQuery = query(
        collection(db, "conversations", activeId, "messages"),
        orderBy("createdAt", "desc"),
        limit(50),
      );
      unsubMsgs = onSnapshot(
        msgQuery,
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<MessageDoc, "id">) }))
            .reverse();
          setMessages(rows);
          void authFetch(`/api/conversations/${encodeURIComponent(activeId)}/read`, {
            method: "POST",
          }).catch(() => {});
        },
        () => {},
      );

      unsubPres = onSnapshot(
        collection(db, "conversations", activeId, "presence"),
        (snap) => {
          setPresenceList(
            snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<ChatPresenceDoc, "uid">) })),
          );
        },
        () => {},
      );
    }

    // Online presence heartbeat
    void authFetch(`/api/conversations/${encodeURIComponent(activeId)}/presence`, {
      method: "POST",
      body: JSON.stringify({ online: true, typing: false }),
    }).catch(() => {});

    return () => {
      unsubMsgs?.();
      unsubPres?.();
      void authFetch(`/api/conversations/${encodeURIComponent(activeId)}/presence`, {
        method: "POST",
        body: JSON.stringify({ online: false, typing: false }),
      }).catch(() => {});
    };
  }, [chatUser, activeId, authFetch]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, failedQueue.length]);

  const handleLoadOlder = async () => {
    if (!activeId || messages.length === 0 || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const oldestTs = messages[0]?.createdAt;
      const res = await authFetch(
        `/api/conversations/${encodeURIComponent(activeId)}/messages?limit=40&before=${oldestTs}`,
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.messages)) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const older = (data.messages as MessageDoc[]).filter((m) => !seen.has(m.id));
          return [...older, ...prev];
        });
        setHasMoreHistory(Boolean(data.hasMore));
      }
    } finally {
      setLoadingOlder(false);
    }
  };

  const notifyTyping = (typing: boolean) => {
    if (!activeId || !chatUser) return;
    void authFetch(`/api/conversations/${encodeURIComponent(activeId)}/presence`, {
      method: "POST",
      body: JSON.stringify({ online: true, typing }),
    }).catch(() => {});
  };

  const sendPayload = async (
    payload: {
      type: "text" | "image" | "audio" | "location";
      text?: string;
      mediaUrl?: string;
      mediaPublicId?: string;
      durationSec?: number;
      location?: { lat: number; lng: number; address?: string };
    },
    providedClientId?: string,
  ) => {
    if (!activeId || !chatUser) return;
    const clientMessageId = providedClientId || createClientMessageId();
    setSending(true);
    setActionError(null);
    try {
      const res = await authFetch(`/api/conversations/${encodeURIComponent(activeId)}/messages`, {
        method: "POST",
        body: JSON.stringify({ ...payload, clientMessageId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to send message.");
      }
      setFailedQueue((q) => q.filter((f) => f.clientMessageId !== clientMessageId));
      if (data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message],
        );
      }
      void loadConversations();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error sending message.";
      if (payload.type === "text" || payload.type === "location") {
        setFailedQueue((q) => [
          ...q.filter((f) => f.clientMessageId !== clientMessageId),
          {
            clientMessageId,
            type: payload.type as "text" | "location",
            text: payload.text,
            location: payload.location,
            error: msg,
            createdAt: Date.now(),
          },
        ]);
      } else {
        setActionError(msg);
      }
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async () => {
    const clean = textInput.trim();
    if (!clean || !activeId) return;
    setTextInput("");
    notifyTyping(false);
    await sendPayload({ type: "text", text: clean });
  };

  const uploadMediaWithProgress = async (
    blob: Blob,
    filename: string,
  ): Promise<{ url: string; publicId: string; duration?: number }> => {
    const auth = getChatClientAuth();
    const token = await auth?.currentUser?.getIdToken();

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/uploads/cloudinary");
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };

      xhr.onload = () => {
        setUploadProgress(null);
        try {
          const data = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && data.url) {
            resolve(data);
          } else {
            reject(new Error(data.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error("Invalid upload response."));
        }
      };

      xhr.onerror = () => {
        setUploadProgress(null);
        reject(new Error("Network error uploading media."));
      };

      const form = new FormData();
      form.append("conversationId", activeId);
      form.append("file", blob, filename);
      xhr.send(form);
    });
  };

  const handleConfirmSendImage = async () => {
    if (!stagedImage || !activeId) return;
    try {
      const uploaded = await uploadMediaWithProgress(stagedImage.file, stagedImage.file.name);
      URL.revokeObjectURL(stagedImage.previewUrl);
      setStagedImage(null);
      await sendPayload({
        type: "image",
        mediaUrl: uploaded.url,
        mediaPublicId: uploaded.publicId,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Image upload failed.");
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setActionError("Please select an image smaller than 10 MB.");
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setStagedImage({ file, previewUrl });
  };

  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setActionError("Voice recording is unavailable in this browser/device.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSec(0);
      setRecording(true);
      recordTimerRef.current = setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      setActionError("Microphone permission is required to record a voice note.");
    }
  };

  const stopAndSendVoice = async (cancel = false) => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    const recorder = mediaRecorderRef.current;
    const recordedDuration = recordSec;
    setRecording(false);
    setRecordSec(0);

    if (!recorder || recorder.state === "inactive") return;

    await new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      recorder.stop();
    });

    if (cancel) {
      recordChunksRef.current = [];
      return;
    }

    const blob = new Blob(recordChunksRef.current, {
      type: recorder.mimeType || "audio/webm",
    });
    recordChunksRef.current = [];
    if (blob.size < 200) return;

    try {
      const ext = (recorder.mimeType || "").includes("mp4") ? "m4a" : "webm";
      const uploaded = await uploadMediaWithProgress(blob, createVoiceFilename(ext));
      await sendPayload({
        type: "audio",
        mediaUrl: uploaded.url,
        mediaPublicId: uploaded.publicId,
        durationSec: uploaded.duration || Math.max(1, recordedDuration),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Voice upload failed.");
    }
  };

  const handleShareLocation = () => {
    if (!navigator.geolocation || !activeId) {
      setActionError("GPS location is unavailable on this device.");
      return;
    }
    setSharingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
        if (key) {
          try {
            const geoRes = await fetch(
              `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${key}`,
            );
            const geoData = await geoRes.json();
            if (geoData.results?.[0]?.formatted_address) {
              address = geoData.results[0].formatted_address;
            }
          } catch {}
        }
        await sendPayload({ type: "location", location: { lat, lng, address } });
        setSharingLocation(false);
      },
      () => {
        setSharingLocation(false);
        setActionError("Could not access GPS location. Please allow location permission.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleCallCounterparty = async () => {
    if (!activeId) return;
    setCalling(true);
    setActionError(null);
    try {
      const res = await authFetch(`/api/conversations/${encodeURIComponent(activeId)}/call-target`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.dialUri) {
        throw new Error(data.error || "Phone number unavailable for this booking.");
      }
      window.location.href = data.dialUri;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not initiate phone call.");
    } finally {
      setCalling(false);
    }
  };

  const handleCreateSupportTicket = async (categoryId: string) => {
    if (!chatUser || creatingTicket) return;
    setCreatingTicket(true);
    setActionError(null);
    try {
      const type =
        initialType === "partner_support" || callerRole === "partner"
          ? "partner_support"
          : "customer_support";
      const res = await authFetch("/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          type,
          category: categoryId,
          bookingId: initialBookingId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.conversation) {
        throw new Error(data.error || "Could not create support conversation.");
      }
      setShowNewTicketModal(false);
      setConversations((prev) =>
        prev.some((c) => c.id === data.conversation.id)
          ? prev
          : [data.conversation, ...prev],
      );
      setActiveId(data.conversation.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not open support ticket.");
    } finally {
      setCreatingTicket(false);
    }
  };

  const handleStatusChange = async (nextStatus: TicketStatus) => {
    if (!activeId) return;
    setUpdatingStatus(true);
    try {
      const res = await authFetch(`/api/conversations/${encodeURIComponent(activeId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await loadConversations();
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleClaimTicket = async () => {
    if (!activeId) return;
    setUpdatingStatus(true);
    try {
      const res = await authFetch("/api/support/assign", {
        method: "POST",
        body: JSON.stringify({ conversationId: activeId }),
      });
      if (res.ok) await loadConversations();
    } finally {
      setUpdatingStatus(false);
    }
  };

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (filterType !== "all" && c.type !== filterType) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      return true;
    });
  }, [conversations, filterType, statusFilter]);

  const [presenceNow, setPresenceNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setPresenceNow(Date.now());
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  const otherPresence = useMemo(() => {
    if (!chatUser) return null;
    return presenceList.find(
      (p) =>
        p.uid !== chatUser.uid &&
        p.online &&
        (presenceNow === 0 || presenceNow - Number(p.lastSeenAt || 0) < 90_000),
    );
  }, [presenceList, chatUser, presenceNow]);

  const otherTyping = Boolean(otherPresence?.typing);

  const supportCategoryChoices =
    callerRole === "partner" || initialType === "partner_support"
      ? PARTNER_SUPPORT_CATEGORIES
      : CUSTOMER_SUPPORT_CATEGORIES;

  if (!authReady) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
          <Loader2 className="size-5 animate-spin text-[#C45508]" />
          <span className="text-sm font-semibold text-slate-700">Connecting securely to Repair Series Chat...</span>
        </div>
      </div>
    );
  }

  if (authError || !chatUser) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-[#FDE7DD] text-[#C45508]">
            <ShieldCheck className="size-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Repair Series Chat &amp; Support</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {authError ||
              "Open Chat & Support directly from your signed-in Repair Series Customer App, Partner App, or Admin Panel to start secure encrypted messaging."}
          </p>
          {healthInfo && !healthInfo.firebaseConfigured ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Chat Firebase credentials are not configured yet (`CHAT_FIREBASE_*` &amp; `CHAT_INTEGRATION_SECRET`).
            </div>
          ) : null}
          {!embedded ? (
            <a
              href="https://www.repairseries.in/dashboard/bookings"
              className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-[#C45508] px-6 text-sm font-semibold text-white hover:bg-[#9A4206]"
            >
              Go to Repair Series Bookings
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={`${embedded ? "h-[600px]" : "h-[calc(100vh-2rem)] sm:my-4 mx-auto max-w-6xl"} flex overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`}>
      {/* Left Conversation List */}
      <aside className={`${activeId ? "hidden md:flex" : "flex"} w-full md:w-80 shrink-0 flex-col border-r border-slate-200 bg-[#F8F6F4]`}>
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {supportConsole ? "Support Console" : "Messages & Support"}
            </h2>
            <p className="text-[11px] font-medium text-slate-500 capitalize">{callerRole} Portal</p>
          </div>
          {!supportConsole ? (
            <button
              type="button"
              onClick={() => setShowNewTicketModal(true)}
              className="inline-flex items-center gap-1 rounded-full bg-[#C45508] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#9A4206]"
            >
              <MessageSquarePlus className="size-3.5" />
              <span>Support</span>
            </button>
          ) : null}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-white/80 px-3 py-2">
          {(["all", "booking", "customer_support", "partner_support"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                filterType === t
                  ? "bg-[#C45508] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {t === "all"
                ? "All"
                : t === "booking"
                  ? "Bookings"
                  : t === "customer_support"
                    ? "Customer"
                    : "Partner"}
            </button>
          ))}
          {supportConsole ? (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="assigned">Assigned</option>
              <option value="waiting">Waiting</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No conversations yet. Tap <strong>+ Support</strong> above to contact Repair Series Support.
            </div>
          ) : (
            filteredConversations.map((c) => {
              const unread = Number(c.unreadCounts?.[chatUser.uid] || 0);
              const title =
                c.type === "booking"
                  ? callerRole === "partner"
                    ? c.customerName || "Customer"
                    : c.partnerName || c.serviceName || "Booking Chat"
                  : c.categoryLabel || "Support Ticket";
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`w-full px-4 py-3 text-left transition hover:bg-white ${
                    activeId === c.id ? "bg-white border-l-4 border-[#C45508]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900">{title}</span>
                    {unread > 0 ? (
                      <span className="rounded-full bg-[#C45508] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {unread}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">{formatMsgTime(c.lastMessageAt)}</span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] text-slate-500">
                      {c.lastMessageText || "No messages yet"}
                    </span>
                    <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold capitalize ${statusPillClass(c.status)}`}>
                      {c.status}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Conversation Stream */}
      <section className={`${activeId ? "flex" : "hidden md:flex"} flex-1 flex-col bg-white`}>
        {!activeConversation ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
            <p className="text-sm font-semibold text-slate-700">Select a conversation to begin</p>
            {!supportConsole ? (
              <button
                type="button"
                onClick={() => setShowNewTicketModal(true)}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#C45508] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#9A4206]"
              >
                <MessageSquarePlus className="size-4" />
                <span>Start Support Chat</span>
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Header */}
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveId("")}
                  className="md:hidden rounded-full p-1.5 text-slate-600 hover:bg-slate-100"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="truncate text-sm font-bold text-slate-900">
                      {activeConversation.type === "booking"
                        ? callerRole === "partner"
                          ? activeConversation.customerName || "Customer"
                          : activeConversation.partnerName || activeConversation.serviceName || "Assigned Partner"
                        : activeConversation.categoryLabel || "Repair Series Support"}
                    </h1>
                    {otherPresence ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        {otherTyping ? "Typing..." : "Online"}
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate text-[11px] text-slate-500">
                    {activeConversation.bookingId
                      ? `Booking #${activeConversation.bookingId}${activeConversation.serviceName ? ` · ${activeConversation.serviceName}` : ""}`
                      : activeConversation.assignedSupportName
                        ? `Handled by ${activeConversation.assignedSupportName}`
                        : "Waiting for support agent"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeConversation.type === "booking" && !supportConsole ? (
                  <button
                    type="button"
                    disabled={calling}
                    onClick={() => void handleCallCounterparty()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    {calling ? <Loader2 className="size-3.5 animate-spin" /> : <Phone className="size-3.5" />}
                    <span>Call</span>
                  </button>
                ) : null}

                {supportConsole ? (
                  <>
                    {!activeConversation.assignedSupportId ? (
                      <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleClaimTicket()}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <UserCheck className="size-3.5" />
                        <span>Claim</span>
                      </button>
                    ) : null}
                    <select
                      disabled={updatingStatus}
                      value={activeConversation.status}
                      onChange={(e) => void handleStatusChange(e.target.value as TicketStatus)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                    >
                      <option value="open">Open</option>
                      <option value="assigned">Assigned</option>
                      <option value="waiting">Waiting</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </>
                ) : null}
              </div>
            </header>

            {actionError ? (
              <div className="flex items-center justify-between bg-red-50 px-4 py-2 text-xs font-medium text-red-700 border-b border-red-100">
                <span>{actionError}</span>
                <button type="button" onClick={() => setActionError(null)}>
                  <X className="size-3.5" />
                </button>
              </div>
            ) : null}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto bg-[#F8F6F4] px-4 py-4 space-y-3">
              {hasMoreHistory ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() => void handleLoadOlder()}
                    className="rounded-full border border-slate-200 bg-white px-4 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    {loadingOlder ? "Loading..." : "Load earlier messages"}
                  </button>
                </div>
              ) : null}

              {messages.map((m) => {
                if (m.senderRole === "system" || m.type === "system") {
                  return (
                    <div key={m.id} className="flex justify-center">
                      <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-600 shadow-2xs">
                        {m.text}
                      </span>
                    </div>
                  );
                }

                const isMine = m.senderId === chatUser.uid;
                const readCount = (m.readBy || []).filter((id) => id !== m.senderId).length;
                const deliveredCount = (m.deliveredBy || []).filter((id) => id !== m.senderId).length;

                return (
                  <div key={m.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm shadow-2xs ${
                        isMine
                          ? "bg-[#C45508] text-white rounded-br-sm"
                          : "bg-white text-slate-900 border border-slate-200 rounded-bl-sm"
                      }`}
                    >
                      {!isMine ? (
                        <div className="mb-1 text-[10px] font-bold text-[#9A4206]">
                          {m.senderName}
                        </div>
                      ) : null}

                      {m.type === "image" && m.mediaUrl ? (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(m.mediaUrl || null)}
                          className="block overflow-hidden rounded-xl"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={m.mediaUrl}
                            alt="Chat attachment"
                            className="max-h-60 w-auto rounded-xl object-cover"
                          />
                        </button>
                      ) : null}

                      {m.type === "audio" && m.mediaUrl ? (
                        <div className="flex items-center gap-2.5 min-w-[180px]">
                          <button
                            type="button"
                            onClick={() => {
                              if (playingMsgId === m.id) {
                                audioRef.current?.pause();
                                setPlayingMsgId(null);
                              } else {
                                if (audioRef.current) audioRef.current.pause();
                                const el = new Audio(m.mediaUrl);
                                audioRef.current = el;
                                el.onended = () => setPlayingMsgId(null);
                                void el.play();
                                setPlayingMsgId(m.id);
                              }
                            }}
                            className={`flex size-8 items-center justify-center rounded-full ${
                              isMine ? "bg-white/20 text-white" : "bg-[#FDE7DD] text-[#C45508]"
                            }`}
                          >
                            {playingMsgId === m.id ? (
                              <Pause className="size-4" />
                            ) : (
                              <Play className="size-4" />
                            )}
                          </button>
                          <div className="text-xs font-medium">
                            Voice note {m.durationSec ? `(${m.durationSec}s)` : ""}
                          </div>
                        </div>
                      ) : null}

                      {m.type === "location" && m.location ? (
                        <a
                          href={`https://www.google.com/maps?q=${m.location.lat},${m.location.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`block rounded-xl border p-2.5 text-xs ${
                            isMine
                              ? "border-white/25 bg-black/15 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-bold">
                            <MapPin className="size-3.5 shrink-0" />
                            <span>Shared Google Maps Location</span>
                          </div>
                          {m.location.address ? (
                            <p className="mt-1 opacity-90 line-clamp-2">{m.location.address}</p>
                          ) : null}
                        </a>
                      ) : null}

                      {m.text ? (
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>
                      ) : null}

                      <div
                        className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                          isMine ? "text-white/80" : "text-slate-400"
                        }`}
                      >
                        <span>{formatMsgTime(m.createdAt)}</span>
                        {isMine ? (
                          readCount > 0 ? (
                            <CheckCheck className="size-3 text-sky-200" />
                          ) : deliveredCount > 0 ? (
                            <CheckCheck className="size-3" />
                          ) : (
                            <Check className="size-3" />
                          )
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Failed messages retry strip */}
              {failedQueue.map((f) => (
                <div key={f.clientMessageId} className="flex justify-end">
                  <div className="max-w-[78%] rounded-2xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs text-red-900">
                    <p>{f.text || "Location share"}</p>
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <span className="text-[10px] text-red-700">{f.error}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void sendPayload(
                            { type: f.type, text: f.text, location: f.location },
                            f.clientMessageId,
                          )
                        }
                        className="inline-flex items-center gap-1 font-bold text-[#C45508] hover:underline"
                      >
                        <RefreshCw className="size-3" /> Retry
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              <div ref={messagesEndRef} />
            </div>

            {/* Staged Image Preview */}
            {stagedImage ? (
              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={stagedImage.previewUrl}
                    alt="Preview"
                    className="size-14 rounded-xl object-cover border border-slate-200"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-slate-800 truncate max-w-[180px]">
                      {stagedImage.file.name}
                    </p>
                    {uploadProgress != null ? (
                      <p className="text-[#C45508] font-bold">Uploading {uploadProgress}%</p>
                    ) : (
                      <p className="text-slate-500">Ready to send</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(stagedImage.previewUrl);
                      setStagedImage(null);
                    }}
                    className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={uploadProgress != null}
                    onClick={() => void handleConfirmSendImage()}
                    className="rounded-full bg-[#C45508] px-4 py-1.5 text-xs font-bold text-white"
                  >
                    {uploadProgress != null ? "Uploading..." : "Send Photo"}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Input Bar */}
            {activeConversation.status === "closed" ? (
              <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-center text-xs font-medium text-slate-600">
                This conversation is closed.
              </div>
            ) : (
              <div className="border-t border-slate-200 bg-white px-3 py-2.5">
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFilePick}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFilePick}
                  className="hidden"
                />

                {recording ? (
                  <div className="flex items-center justify-between rounded-2xl bg-red-50 px-4 py-2.5 border border-red-200">
                    <div className="flex items-center gap-2 text-xs font-bold text-red-700">
                      <span className="size-2.5 rounded-full bg-red-500 animate-pulse" />
                      <span>Recording voice message · {recordSec}s</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void stopAndSendVoice(true)}
                        className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void stopAndSendVoice(false)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#C45508] px-3.5 py-1 text-xs font-bold text-white"
                      >
                        <Square className="size-3" /> Send
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-end gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      title="Camera"
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                    >
                      <Camera className="size-4.5" />
                    </button>
                    <button
                      type="button"
                      title="Upload Image"
                      onClick={() => galleryInputRef.current?.click()}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                    >
                      <ImageIcon className="size-4.5" />
                    </button>
                    <button
                      type="button"
                      title="Share Location"
                      disabled={sharingLocation}
                      onClick={handleShareLocation}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                    >
                      {sharingLocation ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <MapPin className="size-4.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Record Voice"
                      onClick={() => void startVoiceRecording()}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
                    >
                      <Mic className="size-4.5" />
                    </button>

                    <textarea
                      rows={1}
                      value={textInput}
                      onChange={(e) => {
                        setTextInput(e.target.value);
                        notifyTyping(true);
                        if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
                        typingTimerRef.current = setTimeout(() => notifyTyping(false), 2000);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendText();
                        }
                      }}
                      placeholder="Type a message..."
                      className="max-h-28 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-[#C45508] focus:bg-white focus:outline-hidden"
                    />

                    <button
                      type="button"
                      disabled={sending || !textInput.trim()}
                      onClick={() => void handleSendText()}
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#C45508] text-white shadow-xs hover:bg-[#9A4206] disabled:opacity-45"
                    >
                      {sending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Send className="size-4" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* Support Category Selector Modal */}
      {showNewTicketModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Select Support Category
              </h3>
              <button type="button" onClick={() => setShowNewTicketModal(false)}>
                <X className="size-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {supportCategoryChoices.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  disabled={creatingTicket}
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    void handleCreateSupportTicket(cat.id);
                  }}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    selectedCategory === cat.id
                      ? "border-[#C45508] bg-[#FDE7DD]/40"
                      : "border-slate-200 hover:border-[#C45508]/50 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">{cat.label}</span>
                    <span className="text-[10px] font-semibold text-[#C45508]">{cat.slaHint}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{cat.description}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Image Lightbox */}
      {lightboxUrl ? (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Full preview"
            className="max-h-[90vh] max-w-full rounded-2xl object-contain"
          />
        </div>
      ) : null}
    </div>
  );
}
