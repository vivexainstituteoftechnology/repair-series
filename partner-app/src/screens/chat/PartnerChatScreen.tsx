import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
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
import { Ionicons } from "@expo/vector-icons";
import { Header } from "../../components/common/Header";
import { COLORS, RADIUS, SPACING } from "../../config/theme";
import { db } from "../../services/firebase";
import { useAuth } from "../../context/AuthContext";
import { useBookings } from "../../context/BookingContext";
import {
  PARTNER_CHAT_SUPPORT_CATEGORIES,
  resolveSupportConversationId,
  SupportChatMessage,
} from "../../services/chatService";
import {
  evaluateCustomerCallEligibility,
  showCallLockedAlert,
  verifyAndDialCustomer,
  useServerNow,
} from "../../hooks/useServerCallGate";

export const PartnerChatScreen = ({ route, navigation }: any) => {
  const bookingId: string | undefined = route?.params?.bookingId;
  const customerName: string | undefined = route?.params?.customerName;
  const initialMode: "booking" | "partner_support" =
    route?.params?.mode === "partner_support" || !bookingId
      ? "partner_support"
      : "booking";

  const { user, partnerDoc } = useAuth();
  const { bookings } = useBookings();
  const chatBooking = bookingId ? bookings.find((b) => b.id === bookingId) : undefined;
  const provisionalNow = useServerNow();
  const callEligibility = evaluateCustomerCallEligibility(chatBooking, provisionalNow);
  useServerNow(callEligibility.reason === "too_early" ? callEligibility.unlockAtMs : null);
  const bookingStatusNorm = String(chatBooking?.status || "").toLowerCase().replace(/\s+/g, "");
  const bookingLifecycleNorm = String(chatBooking?.lifecycleStatus || "").toUpperCase();
  const isChatClosed =
    initialMode === "booking" &&
    Boolean(chatBooking) &&
    (bookingStatusNorm === "completed" ||
      bookingStatusNorm === "visitonly" ||
      bookingStatusNorm === "cancelled" ||
      bookingStatusNorm === "canceled" ||
      bookingLifecycleNorm === "COMPLETED" ||
      bookingLifecycleNorm === "VISIT_ONLY" ||
      bookingLifecycleNorm === "CANCELLED");

  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("job_issue");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const listRef = useRef<FlatList<SupportChatMessage> | null>(null);

  const uid = user?.uid || partnerDoc?.id || "";
  const convId = uid
    ? resolveSupportConversationId({ mode: initialMode, bookingId, partnerUid: uid })
    : "";

  const setupChat = useCallback(async () => {
    if (!uid || !convId) {
      setError("Please sign in again to open chat.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const convRef = doc(db, "supportConversations", convId);
    const snap = await getDoc(convRef);
    const participants = new Set<string>([uid]);
    if (chatBooking?.customerId) participants.add(String(chatBooking.customerId));

    if (!snap.exists()) {
      await setDoc(convRef, {
        type: initialMode,
        ...(bookingId ? { bookingId } : {}),
        userId: uid,
        userRole: "technician",
        userName: String(partnerDoc?.name || "Partner"),
        category: selectedCategory,
        participantIds: Array.from(participants),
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
  }, [uid, convId, chatBooking?.customerId, initialMode, bookingId, partnerDoc?.name, selectedCategory]);

  useEffect(() => {
    if (!uid || !convId) return;
    let cancelled = false;
    let unsub: (() => void) | null = null;

    setupChat()
      .then(() => {
        if (cancelled) return;
        const msgQ = query(
          collection(db, "supportConversations", convId, "messages"),
          orderBy("createdAt", "asc"),
        );
        unsub = onSnapshot(
          msgQ,
          (snap) => {
            const rows: SupportChatMessage[] = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SupportChatMessage, "id">),
            }));
            setMessages(rows);
            setLoading(false);
            setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
          },
          (err) => {
            setError(err?.message || "Unable to load messages.");
            setLoading(false);
          },
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || "Unable to connect to chat.");
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [uid, convId, setupChat, retryTick]);

  const handleSend = async () => {
    const text = draft.trim().slice(0, 4000);
    if (!text || !uid || !convId || sending) return;
    setSending(true);
    setError(null);
    try {
      await addDoc(collection(db, "supportConversations", convId, "messages"), {
        senderId: uid,
        senderRole: "technician",
        type: "text",
        text,
        readBy: [uid],
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, "supportConversations", convId), {
        lastMessageText: text.slice(0, 120),
        lastMessageType: "text",
        lastMessageAt: serverTimestamp(),
        unreadByAdmin: increment(1),
        category: selectedCategory,
        status: "open",
        updatedAt: serverTimestamp(),
      });
      setDraft("");
    } catch (err: any) {
      setError(err?.message || "Failed to send message. Please retry.");
    } finally {
      setSending(false);
    }
  };

  const handleCall = () => {
    if (!bookingId) return;
    // Never skip gate while chatBooking is still loading — callEligibility fails closed until verified
    if (!chatBooking || !callEligibility.eligible) {
      showCallLockedAlert(callEligibility);
      return;
    }
    void verifyAndDialCustomer(bookingId, callEligibility);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
    >
      <Header
        title={initialMode === "booking" ? "Chat with Customer" : "Partner Support"}
        subtitle={
          bookingId
            ? `Booking #${bookingId.slice(-6)}${customerName ? ` · ${customerName}` : ""}`
            : "Real-time help desk"
        }
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          initialMode === "booking" && bookingId && !isChatClosed ? (
            <TouchableOpacity
              onPress={handleCall}
              style={[styles.callChip, !callEligibility.eligible && styles.callChipLocked]}
            >
              <Ionicons
                name={callEligibility.eligible ? "call" : "lock-closed"}
                size={15}
                color={callEligibility.eligible ? COLORS.primary : COLORS.textMuted}
              />
            </TouchableOpacity>
          ) : null
        }
      />

      {initialMode === "partner_support" && messages.length === 0 ? (
        <View style={styles.topicWrap}>
          {PARTNER_CHAT_SUPPORT_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setSelectedCategory(cat.id)}
                style={[styles.topicChip, active && styles.topicChipActive]}
              >
                <Text style={[styles.topicText, active && styles.topicTextActive]}>
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={COLORS.primary} />
          <Text style={styles.muted}>Loading chat…</Text>
        </View>
      ) : error && messages.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => setRetryTick((t) => t + 1)} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          initialNumToRender={16}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="chatbubble-ellipses-outline" size={32} color={COLORS.textMuted} />
              <Text style={styles.muted}>Send a message below to start chatting.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.senderId === uid;
            return (
              <View style={[styles.bubbleRow, mine ? styles.alignEnd : styles.alignStart]}>
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                  {!mine ? (
                    <Text style={styles.senderTag}>
                      {item.senderRole === "admin" ? "Support" : "Customer"}
                    </Text>
                  ) : null}
                  {item.type === "image" && item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.chatImage} />
                  ) : (
                    <Text style={[styles.msgText, mine && { color: "#FFFFFF" }]}>{item.text}</Text>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}

      {error && messages.length > 0 ? (
        <Text style={styles.inlineError}>{error}</Text>
      ) : null}

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          maxLength={4000}
          editable={!isChatClosed}
          placeholder={isChatClosed ? "Chat closed for this booking" : "Type your message…"}
          placeholderTextColor={COLORS.textMuted}
          multiline
        />
        <TouchableOpacity
          onPress={handleSend}
          disabled={isChatClosed || sending || !draft.trim()}
          style={[styles.sendBtn, (isChatClosed || sending || !draft.trim()) && { opacity: 0.45 }]}
        >
          {sending ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="send" size={18} color="#FFFFFF" />
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.lg, gap: 8 },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 48, gap: 8 },
  muted: { fontSize: 13, color: COLORS.textSecondary, textAlign: "center" },
  errorText: { fontSize: 13, color: COLORS.danger, textAlign: "center", fontWeight: "600" },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 8,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  callChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  callChipLocked: { backgroundColor: "#F1F5F9" },
  topicWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
  },
  topicChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.full,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topicChipActive: { backgroundColor: COLORS.primaryLight, borderColor: COLORS.primary },
  topicText: { fontSize: 11, fontWeight: "600", color: COLORS.textSecondary },
  topicTextActive: { color: COLORS.primaryDark, fontWeight: "700" },
  listContent: { padding: SPACING.md, gap: 8 },
  bubbleRow: { flexDirection: "row" },
  alignEnd: { justifyContent: "flex-end" },
  alignStart: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  bubbleMine: { backgroundColor: COLORS.primary, borderBottomRightRadius: 4 },
  bubbleOther: {
    backgroundColor: "#FFFFFF",
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  senderTag: { fontSize: 10, fontWeight: "800", color: COLORS.textMuted, marginBottom: 2 },
  msgText: { fontSize: 14, lineHeight: 19, color: COLORS.text },
  chatImage: { width: 200, height: 150, borderRadius: 10 },
  inlineError: {
    backgroundColor: "#FEF2F2",
    color: COLORS.danger,
    fontSize: 12,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    fontWeight: "600",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    padding: SPACING.sm,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  input: {
    flex: 1,
    maxHeight: 100,
    minHeight: 42,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
});
