import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "../../components/common/Header";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import {
  PARTNER_CHAT_SUPPORT_CATEGORIES,
  requestPartnerChatSession,
} from "../../services/chatService";
import { useBookings } from "../../context/BookingContext";
import {
  evaluateCustomerCallEligibility,
  showCallLockedAlert,
  useServerNow,
} from "../../hooks/useServerCallGate";

export const PartnerChatScreen = ({ route, navigation }: any) => {
  const bookingId: string | undefined = route?.params?.bookingId;
  const customerName: string | undefined = route?.params?.customerName;
  const customerPhone: string | undefined = route?.params?.customerPhone;
  const initialMode: "booking" | "partner_support" =
    route?.params?.mode === "partner_support" || !bookingId
      ? "partner_support"
      : "booking";

  const { bookings } = useBookings();
  const chatBooking = bookingId ? bookings.find((b) => b.id === bookingId) : undefined;
  const provisionalNow = useServerNow();
  const callEligibility = evaluateCustomerCallEligibility(chatBooking, provisionalNow);
  useServerNow(callEligibility.reason === "too_early" ? callEligibility.unlockAtMs : null);

  const [loading, setLoading] = useState(true);
  const [chatOrigin, setChatOrigin] = useState<string | null>(null);
  const [ssoAssertion, setSsoAssertion] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("job_issue");
  const [error, setError] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = await requestPartnerChatSession(bookingId);
      if (!session?.chatOrigin || !session?.assertion) {
        throw new Error("Live chat platform is not configured yet.");
      }
      setChatOrigin(session.chatOrigin);
      setSsoAssertion(session.assertion);
    } catch (err: any) {
      setError(
        err?.message ||
          "Unable to reach live chat right now. Ensure internet connectivity or use Call / WhatsApp.",
      );
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const handleOpenChatPortal = async () => {
    if (!chatOrigin || !ssoAssertion) {
      Alert.alert(
        "Chat Unavailable",
        error || "Chat service is not configured yet. Please use Call or WhatsApp.",
      );
      return;
    }

    const qs = new URLSearchParams({
      sso: ssoAssertion,
      type: initialMode,
    });
    if (bookingId) qs.set("bookingId", bookingId);
    if (initialMode === "partner_support" && selectedCategory) {
      qs.set("category", selectedCategory);
    }

    const url = `${chatOrigin.replace(/\/$/, "")}/?${qs.toString()}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Could Not Open Chat", "Please check your internet connection.");
    }
  };

  const handleCall = () => {
    if (chatBooking && !callEligibility.eligible) {
      showCallLockedAlert(callEligibility);
      return;
    }
    if (customerPhone) {
      Linking.openURL(`tel:${customerPhone}`);
    } else {
      Alert.alert("Unavailable", "Customer phone number is unavailable.");
    }
  };

  return (
    <View style={styles.container}>
      <Header
        title={initialMode === "booking" ? "Chat with Customer" : "Partner Support Chat"}
        subtitle={
          bookingId
            ? `Booking #${bookingId}${customerName ? ` · ${customerName}` : ""}`
            : "Choose a topic below to start support chat"
        }
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {initialMode === "booking" && customerPhone ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.label}>Active Customer</Text>
                <Text style={styles.title}>{customerName || "Customer"}</Text>
              </View>
              <TouchableOpacity
                onPress={handleCall}
                style={[
                  styles.callBtn,
                  chatBooking && !callEligibility.eligible && { backgroundColor: COLORS.textTertiary },
                ]}
              >
                <Ionicons name="call" size={16} color="#fff" />
                <Text style={styles.callBtnText}>Call</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {initialMode === "partner_support" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Select Support Category</Text>
            <View style={styles.catList}>
              {PARTNER_CHAT_SUPPORT_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => setSelectedCategory(cat.id)}
                    style={[styles.catItem, active && styles.catItemActive]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.catLabel, active && styles.catLabelActive]}>
                        {cat.label}
                      </Text>
                      {active ? (
                        <Ionicons name="checkmark-circle" size={18} color={COLORS.primary} />
                      ) : null}
                    </View>
                    <Text style={styles.catHint}>{cat.hint}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.card}>
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={COLORS.primary} />
              <Text style={styles.statusText}>Authenticating encrypted chat session...</Text>
            </View>
          ) : error ? (
            <View style={styles.centerBox}>
              <Ionicons name="cloud-offline-outline" size={30} color={COLORS.warning} />
              <Text style={styles.errorText}>{error}</Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                <TouchableOpacity onPress={() => void loadSession()} style={styles.retryBtn}>
                  <Text style={styles.retryBtnText}>Retry Connection</Text>
                </TouchableOpacity>
                {initialMode === "booking" && customerPhone ? (
                  <TouchableOpacity onPress={handleCall} style={styles.callBtn}>
                    <Ionicons name="call" size={14} color="#fff" />
                    <Text style={styles.callBtnText}>Call Customer</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => navigation.navigate("PartnerSupport")}
                    style={styles.retryBtn}
                  >
                    <Text style={styles.retryBtnText}>Support Helpline</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.centerBox}>
              <Ionicons name="chatbubbles" size={32} color={COLORS.primary} />
              <Text style={styles.readyTitle}>Live Chat Session Ready</Text>
              <Text style={styles.statusText}>
                Supports text, photos, voice notes, Google Maps location sharing &amp; read receipts.
              </Text>
              <TouchableOpacity onPress={() => void handleOpenChatPortal()} style={styles.launchBtn}>
                <Ionicons name="open-outline" size={18} color="#fff" />
                <Text style={styles.launchBtnText}>
                  {initialMode === "booking" ? "Open Customer Chat" : "Start Support Ticket"}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.md, gap: SPACING.md },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  label: { ...TYPOGRAPHY.small, color: COLORS.textSecondary },
  title: { ...TYPOGRAPHY.h3, fontWeight: "700", color: COLORS.text },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  callBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.success,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
  },
  callBtnText: { ...TYPOGRAPHY.caption, color: "#fff", fontWeight: "700" },
  catList: { gap: SPACING.xs },
  catItem: {
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  catItemActive: {
    borderColor: COLORS.primary,
    backgroundColor: `${COLORS.primary}12`,
  },
  catLabel: { ...TYPOGRAPHY.body, fontWeight: "700", color: COLORS.text },
  catLabelActive: { color: COLORS.primary },
  catHint: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  centerBox: { alignItems: "center", paddingVertical: SPACING.md, gap: SPACING.xs },
  readyTitle: { ...TYPOGRAPHY.h3, fontWeight: "700", color: COLORS.text },
  statusText: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, textAlign: "center" },
  errorText: { ...TYPOGRAPHY.caption, color: COLORS.danger, textAlign: "center" },
  launchBtn: {
    marginTop: SPACING.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: RADIUS.full,
  },
  launchBtnText: { ...TYPOGRAPHY.body, color: "#fff", fontWeight: "700" },
  retryBtn: {
    marginTop: SPACING.xs,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.full,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryBtnText: { ...TYPOGRAPHY.caption, color: COLORS.primary, fontWeight: "700" },
});
