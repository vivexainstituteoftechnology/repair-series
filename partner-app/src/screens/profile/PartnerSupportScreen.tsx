import React, { useEffect, useState } from "react";
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { doc, onSnapshot } from "firebase/firestore";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { db } from "../../services/firebase";

const HELP_TOPICS = [
  {
    id: "payout-wallet",
    q: "Payout & Wallet Balance",
    a: "Every completed job credits your net earning directly to your Partner Wallet (for online payments) or deducts the platform commission (for cash collections). Your withdrawable balance excludes open payout requests and can be withdrawn anytime from Earnings → Withdraw to Bank.",
  },
  {
    id: "cash-settlement",
    q: "Cash Settlement Verification",
    a: "When you collect cash from a customer, you keep the cash and settle the company commission share from Earnings → Settle Cash. You can pay instantly via Razorpay or upload a UTR/payment proof. Once verified by Admin, your wallet balance updates automatically.",
  },
  {
    id: "cancellation-policy",
    q: "Booking Cancellation Policy",
    a: "If you cannot attend an assigned job due to an unavoidable reason, use Cancel Booking inside Job Details and select a valid reason. Repeated last-minute cancellations affect your reliability score. You cannot cancel a booking once payment or completion has been finalized.",
  },
  {
    id: "otp-unavailable",
    q: "OTP / Customer Not Available",
    a: "Always ask the customer for their 4-digit job-start OTP after arriving within 500m of the address. Calling unlocks 20 minutes before the slot start time (you can chat anytime after assignment). If the customer is unreachable for 15 minutes, message Live Support Chat before leaving.",
  },
  {
    id: "hold-rule",
    q: "48-Hour Hold Rule",
    a: "Started or paused jobs cannot remain open longer than 48 hours without completion or an approved Admin exception. If an overdue hold blocks starting a new booking, finish/close the pending job or contact Support Chat for an approved extension.",
  },
];

export const PartnerSupportScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const [supportPhone, setSupportPhone] = useState("");
  const [supportWhatsApp, setSupportWhatsApp] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [loadingContact, setLoadingContact] = useState(true);
  const [openFaqId, setOpenFaqId] = useState<string | null>(HELP_TOPICS[0].id);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() || {};
          const rawPhone = String(data.supportPhone || data.support_phone || "").trim();
          const rawWa = String(
            data.supportWhatsApp || data.supportWhatsapp || data.support_whatsapp || "",
          ).replace(/\D/g, "");
          const phoneDigits = rawPhone.replace(/\D/g, "");
          setSupportPhone(rawPhone);
          if (rawWa.length >= 10) {
            setSupportWhatsApp(rawWa.length === 10 ? `91${rawWa}` : rawWa);
          } else if (phoneDigits.length >= 10) {
            setSupportWhatsApp(phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits);
          } else {
            setSupportWhatsApp("");
          }
          const rawEmail = String(data.supportEmail || data.support_email || "").trim();
          setSupportEmail(rawEmail && rawEmail.includes("@") ? rawEmail : "");
        }
        setLoadingContact(false);
      },
      () => setLoadingContact(false),
    );
    return unsubscribe;
  }, []);

  const handleLiveChat = () => {
    navigation.navigate("PartnerChat", { mode: "partner_support" });
  };

  const handleCall = () => {
    if (!supportPhone) return;
    void Linking.openURL(`tel:${supportPhone.replace(/\s+/g, "")}`).catch(() => undefined);
  };

  const handleWhatsApp = () => {
    if (!supportWhatsApp) return;
    const text = encodeURIComponent(
      "Hello Repair Series Partner Support, I need assistance with my account or a booking.",
    );
    void Linking.openURL(`https://wa.me/${supportWhatsApp}?text=${text}`).catch(() => undefined);
  };

  const handleEmail = () => {
    if (!supportEmail) return;
    const subject = encodeURIComponent("Repair Series Partner Support Request");
    void Linking.openURL(`mailto:${supportEmail}?subject=${subject}`).catch(() => undefined);
  };

  return (
    <View style={styles.container}>
      <Header
        title="Partner Support & Helpdesk"
        subtitle="Support available 8:00 AM – 8:00 PM IST"
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(SPACING.xxl, insets.bottom + SPACING.xl) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Availability Status Strip */}
        <View style={styles.statusStrip}>
          <View style={styles.statusDot} />
          <Text style={styles.statusText}>
            Operations desk active daily · 8:00 AM – 8:00 PM IST
          </Text>
        </View>

        {/* Quick Contact Actions (Responsive 2x2 Grid) */}
        <Text style={styles.sectionTitle}>Quick Contact</Text>
        <View style={styles.grid}>
          <TouchableOpacity
            activeOpacity={0.78}
            onPress={handleLiveChat}
            style={[styles.actionCard, styles.actionCardPrimary]}
          >
            <View style={[styles.iconBox, styles.iconBoxPrimary]}>
              <Ionicons name="chatbubbles" size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.actionTitlePrimary} numberOfLines={2}>
              Live Support Chat
            </Text>
            <Text style={styles.actionSubPrimary} numberOfLines={2}>
              Fastest reply in-app
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.78}
            disabled={!supportPhone}
            onPress={handleCall}
            style={[styles.actionCard, !supportPhone && { opacity: 0.6 }]}
          >
            <View style={styles.iconBox}>
              <Ionicons name="call-outline" size={20} color={COLORS.primary} />
            </View>
            <Text style={styles.actionTitle} numberOfLines={2}>
              Call Support
            </Text>
            <Text style={styles.actionSub} numberOfLines={1}>
              {loadingContact ? "Loading…" : supportPhone || "Not configured"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.78}
            disabled={!supportWhatsApp}
            onPress={handleWhatsApp}
            style={[styles.actionCard, !supportWhatsApp && { opacity: 0.6 }]}
          >
            <View style={[styles.iconBox, { backgroundColor: "#ECFDF5" }]}>
              <Ionicons name="logo-whatsapp" size={20} color={COLORS.successDark} />
            </View>
            <Text style={styles.actionTitle} numberOfLines={2}>
              WhatsApp Support
            </Text>
            <Text style={styles.actionSub} numberOfLines={2}>
              {loadingContact ? "Loading…" : supportWhatsApp ? "Send photos & booking ID" : "Not configured"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.78}
            disabled={!supportEmail}
            onPress={handleEmail}
            style={[styles.actionCard, !supportEmail && { opacity: 0.6 }]}
          >
            <View style={[styles.iconBox, { backgroundColor: COLORS.backgroundSecondary }]}>
              <Ionicons name="mail-outline" size={20} color={COLORS.text} />
            </View>
            <Text style={styles.actionTitle} numberOfLines={2}>
              Email Support
            </Text>
            <Text style={styles.actionSub} numberOfLines={1}>
              {loadingContact ? "Loading…" : supportEmail || "Not configured"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Common Partner Help Topics (Expandable Accordion) */}
        <Text style={styles.sectionTitle}>Common Help Topics</Text>
        <View style={styles.accordionCard}>
          {HELP_TOPICS.map((item, idx) => {
            const isOpen = openFaqId === item.id;
            const isLast = idx === HELP_TOPICS.length - 1;
            return (
              <View key={item.id} style={!isLast ? styles.accordionDivider : undefined}>
                <TouchableOpacity
                  activeOpacity={0.72}
                  onPress={() => setOpenFaqId(isOpen ? null : item.id)}
                  style={styles.accordionHeader}
                >
                  <Text style={styles.accordionQuestion}>{item.q}</Text>
                  <Ionicons
                    name={isOpen ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={isOpen ? COLORS.primary : COLORS.textMuted}
                  />
                </TouchableOpacity>
                {isOpen ? (
                  <View style={styles.accordionBody}>
                    <Text style={styles.accordionAnswer}>{item.a}</Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        {/* Concise Field Guidelines */}
        <View style={styles.guidelinesCard}>
          <Text style={styles.guidelinesTitle}>Quick Reminders</Text>
          <Text style={styles.guidelineLine}>
            • Carry your Repair Series ID card and keep work photos clear for verification.
          </Text>
          <Text style={styles.guidelineLine}>
            • Always get customer approval inside the app before replacing spare parts.
          </Text>
          <Text style={styles.guidelineLine}>
            • Collect the 4-digit OTP before starting any repair service.
          </Text>
        </View>

        {/* Partner Legal Links */}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 16, marginTop: SPACING.md }}>
          <TouchableOpacity
            onPress={() => navigation.navigate("Legal", { type: "terms" })}
            activeOpacity={0.7}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: COLORS.primaryDark }}>
              Terms &amp; Conditions
            </Text>
          </TouchableOpacity>
          <Text style={{ fontSize: 12.5, color: COLORS.textMuted }}>·</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate("Legal", { type: "privacy" })}
            activeOpacity={0.7}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "700", color: COLORS.primaryDark }}>
              Privacy Policy
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
  },
  statusStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    gap: 8,
    marginBottom: SPACING.lg,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.success,
    flexShrink: 0,
  },
  statusText: {
    ...TYPOGRAPHY.caption,
    fontSize: 12.5,
    fontWeight: "600",
    color: COLORS.text,
    flex: 1,
    flexShrink: 1,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 15,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  actionCard: {
    width: "48.4%",
    minHeight: 112,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    justifyContent: "flex-start",
    flexShrink: 1,
  },
  actionCardPrimary: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.sm,
  },
  iconBoxPrimary: {
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  actionTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.text,
    flexShrink: 1,
  },
  actionSub: {
    ...TYPOGRAPHY.small,
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    flexShrink: 1,
  },
  actionTitlePrimary: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: "#FFFFFF",
    flexShrink: 1,
  },
  actionSubPrimary: {
    ...TYPOGRAPHY.small,
    fontSize: 11.5,
    color: "#FDE7DD",
    marginTop: 2,
    flexShrink: 1,
  },
  accordionCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.lg,
    overflow: "hidden",
  },
  accordionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  accordionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 52,
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    gap: SPACING.sm,
  },
  accordionQuestion: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13.5,
    color: COLORS.text,
    flex: 1,
    flexShrink: 1,
  },
  accordionBody: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
  },
  accordionAnswer: {
    ...TYPOGRAPHY.caption,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  guidelinesCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 6,
  },
  guidelinesTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13.5,
    color: COLORS.text,
    marginBottom: 2,
  },
  guidelineLine: {
    ...TYPOGRAPHY.caption,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 18,
    flexShrink: 1,
  },
});
