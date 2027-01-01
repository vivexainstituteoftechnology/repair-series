import React, { useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../../services/firebase";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../../components/common/Button";
import { useAuth } from "../../context/AuthContext";
import { registerForPushNotificationsAsync } from "../../services/notificationService";

export const PendingApprovalScreen = ({ navigation }: any) => {
  const { partnerDoc, verificationStatus, logout, refreshPartnerDoc } = useAuth();
  const [checking, setChecking] = React.useState(false);
  const [supportPhone, setSupportPhone] = React.useState("");
  const [supportWhatsApp, setSupportWhatsApp] = React.useState("");

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (!snap.exists()) return;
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
        }
      },
      () => undefined,
    );
    return unsub;
  }, []);

  const kycStatus = String(partnerDoc?.kyc?.status || verificationStatus || "pending").toLowerCase();
  const rejectionReason =
    partnerDoc?.kyc?.rejectionReason ||
    partnerDoc?.rejectionReason ||
    partnerDoc?.suspensionReason;
  const docStatus = partnerDoc?.kyc?.documentStatus || {};

  const hasCorrectionRequest = Object.values(docStatus).some(
    (v) => v === "rejected" || v === "correction_requested",
  );
  const isSuspended = verificationStatus === "suspended";
  const isRejected =
    !isSuspended &&
    (verificationStatus === "rejected" ||
      kycStatus === "rejected" ||
      (kycStatus === "under_review" && Boolean(rejectionReason || hasCorrectionRequest)));
  const isIncomplete = !isSuspended && !isRejected && (verificationStatus === "incomplete" || kycStatus === "incomplete");
  const isUnderReview = !isSuspended && !isRejected && !isIncomplete && kycStatus === "under_review";

  useEffect(() => {
    if (partnerDoc?.id && !isSuspended) {
      void registerForPushNotificationsAsync(partnerDoc.id);
    }
  }, [partnerDoc?.id, isSuspended]);

  const handleRefresh = async () => {
    setChecking(true);
    await refreshPartnerDoc();
    setTimeout(() => setChecking(false), 600);
  };

  const handleSupport = () => {
    if (!supportWhatsApp) return;
    const text = encodeURIComponent(
      `Hello Repair Series Support, I need assistance with my Partner KYC (${
        partnerDoc?.name || ""
      }, ${partnerDoc?.phone || ""}, Status: ${verificationStatus}).`,
    );
    Linking.openURL(`https://wa.me/${supportWhatsApp}?text=${text}`);
  };

  const handleCallSupport = () => {
    if (!supportPhone) return;
    Linking.openURL(`tel:${supportPhone.replace(/\s+/g, "")}`);
  };

  const handleOpenKycEditor = () => {
    let targetStep = partnerDoc?.kyc?.step || 1;
    if (docStatus.aadhaar === "rejected" || docStatus.aadhaar === "correction_requested") {
      targetStep = 3;
    } else if (docStatus.pan === "rejected" || docStatus.pan === "correction_requested") {
      targetStep = 3;
    } else if (docStatus.bank === "rejected" || docStatus.bank === "correction_requested") {
      targetStep = 4;
    } else if (docStatus.address === "rejected") {
      targetStep = 2;
    } else if (docStatus.professional === "rejected") {
      targetStep = 5;
    }
    navigation.navigate("Register", { initialStep: targetStep });
  };

  const iconName = isSuspended
    ? "ban-outline"
    : isRejected
      ? "alert-circle-outline"
      : isIncomplete
        ? "document-text-outline"
        : isUnderReview
          ? "shield-checkmark-outline"
          : "hourglass-outline";

  const iconBg = isSuspended || isRejected
    ? `${COLORS.danger}15`
    : isIncomplete
      ? `${COLORS.warning}18`
      : COLORS.primaryLight;

  const iconColor = isSuspended || isRejected
    ? COLORS.danger
    : isIncomplete
      ? COLORS.warningDark
      : COLORS.primary;

  const headline = isSuspended
    ? "Partner Account Suspended"
    : isRejected
      ? "Action Required: Fix KYC"
      : isIncomplete
        ? "Registration Incomplete"
        : isUnderReview
          ? "KYC Under Verification"
          : "KYC Verification Pending";

  const subtitle = isSuspended
    ? "Your partner account has been temporarily paused by operations. Job assignments and online availability are disabled."
    : isRejected
      ? "Our verification team flagged one or more details. Review the feedback below and resubmit your KYC."
      : isIncomplete
        ? "Please finish your registration and mandatory KYC documents to unlock job assignments."
        : isUnderReview
          ? "Our team is actively verifying your identity, bank proof, and service categories."
          : "Your application is queued for verification. We will notify you immediately once activated.";

  const docEntries: Array<{ key: keyof typeof docStatus; label: string }> = [
    { key: "aadhaar", label: "Aadhaar" },
    { key: "pan", label: "PAN Card" },
    { key: "bank", label: "Bank Proof" },
    { key: "address", label: "Address" },
    { key: "professional", label: "Trade Skills" },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.background }} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <View style={[styles.iconCircle, { backgroundColor: iconBg }]}>
          <Ionicons name={iconName as any} size={44} color={iconColor} />
        </View>

        <Text style={styles.title}>{headline}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {/* Remarks Banner */}
        {(isRejected || isSuspended) && rejectionReason ? (
          <View style={styles.rejectionBox}>
            <View style={styles.rejectionHeader}>
              <Ionicons name="warning" size={16} color={COLORS.danger} />
              <Text style={styles.rejectionTitle}>
                {isSuspended ? "Suspension Notice" : "Admin Feedback"}
              </Text>
            </View>
            <Text style={styles.rejectionReason}>{rejectionReason}</Text>
          </View>
        ) : null}

        {/* Document Status Chips */}
        {Object.keys(docStatus).length > 0 && !isSuspended ? (
          <View style={styles.docGrid}>
            {docEntries.map((item) => {
              const st = String(docStatus[item.key] || "pending").toLowerCase();
              const isBad = st === "rejected" || st === "correction_requested";
              const isGood = st === "approved";
              return (
                <View
                  key={item.key}
                  style={[
                    styles.docChip,
                    isGood && styles.docChipGood,
                    isBad && styles.docChipBad,
                  ]}
                >
                  <Ionicons
                    name={
                      isGood
                        ? "checkmark-circle"
                        : isBad
                          ? "close-circle"
                          : "time-outline"
                    }
                    size={13}
                    color={isGood ? COLORS.successDark : isBad ? COLORS.danger : COLORS.warningDark}
                  />
                  <Text
                    style={[
                      styles.docChipText,
                      isGood && { color: COLORS.successDark },
                      isBad && { color: COLORS.dangerDark },
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Onboarding Timeline */}
        {!isSuspended ? (
          <View style={styles.timelineBox}>
            <View style={styles.timelineRow}>
              <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
              <Text style={styles.timelineTextDone}>Partner Account Created</Text>
            </View>
            <View style={styles.timelineDivider} />
            <View style={styles.timelineRow}>
              <Ionicons
                name={
                  isRejected
                    ? "alert-circle"
                    : isIncomplete
                      ? "ellipse-outline"
                      : "checkmark-circle"
                }
                size={18}
                color={
                  isRejected
                    ? COLORS.danger
                    : isIncomplete
                      ? COLORS.textTertiary
                      : COLORS.success
                }
              />
              <Text
                style={[
                  styles.timelineTextDone,
                  isRejected && { color: COLORS.danger },
                  isIncomplete && { color: COLORS.textSecondary },
                ]}
              >
                {isRejected
                  ? "KYC Correction Needed"
                  : isIncomplete
                    ? "Mandatory KYC Submission Pending"
                    : "KYC Documents Submitted"}
              </Text>
            </View>
            <View style={styles.timelineDivider} />
            <View style={styles.timelineRow}>
              <Ionicons
                name="time-outline"
                size={18}
                color={isUnderReview ? COLORS.primary : COLORS.textTertiary}
              />
              <Text
                style={[
                  styles.timelineText,
                  isUnderReview && { color: COLORS.primary, fontWeight: "700" },
                ]}
              >
                Admin Verification & Account Activation
              </Text>
            </View>
          </View>
        ) : null}

        {/* Profile Snapshot Box */}
        {partnerDoc && (
          <View style={styles.snapshotBox}>
            <View style={styles.snapshotRow}>
              <Text style={styles.snapshotKey}>Partner Name:</Text>
              <Text style={styles.snapshotVal}>{partnerDoc.name}</Text>
            </View>
            <View style={styles.snapshotRow}>
              <Text style={styles.snapshotKey}>Mobile Number:</Text>
              <Text style={styles.snapshotVal}>{partnerDoc.phone || "—"}</Text>
            </View>
            <View style={styles.snapshotRow}>
              <Text style={styles.snapshotKey}>City & Zone:</Text>
              <Text style={styles.snapshotVal}>{partnerDoc.city || "Gurugram"}</Text>
            </View>
            <View style={styles.snapshotRow}>
              <Text style={styles.snapshotKey}>Status:</Text>
              <Text
                style={[
                  styles.snapshotVal,
                  {
                    color: isSuspended || isRejected
                      ? COLORS.danger
                      : isUnderReview
                        ? COLORS.primary
                        : COLORS.warningDark,
                    fontWeight: "800",
                  },
                ]}
              >
                {(isSuspended ? "SUSPENDED" : kycStatus).replace(/_/g, " ").toUpperCase()}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.actionContainer}>
          {isRejected || isIncomplete ? (
            <Button
              title={isRejected ? "Fix & Resubmit KYC" : "Complete Registration & KYC"}
              onPress={handleOpenKycEditor}
              variant="primary"
              size="lg"
              icon={<Ionicons name="create-outline" size={18} color="#fff" />}
              style={styles.btn}
            />
          ) : null}

          <Button
            title="Check Approval Status"
            onPress={handleRefresh}
            loading={checking}
            variant={isRejected || isIncomplete ? "outline" : "primary"}
            size="md"
            style={styles.btn}
          />

          <Button
            title="WhatsApp Partner Support"
            onPress={handleSupport}
            variant="outline"
            size="md"
            icon={<Ionicons name="logo-whatsapp" size={18} color={COLORS.primary} />}
            style={styles.btn}
          />

          {isSuspended ? (
            <Button
              title="Call Operations Helpline"
              onPress={handleCallSupport}
              variant="outline"
              size="md"
              icon={<Ionicons name="call-outline" size={18} color={COLORS.primary} />}
              style={styles.btn}
            />
          ) : null}

          <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Sign Out & Switch Account</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    padding: SPACING.lg,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },
  iconCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.h2,
    color: COLORS.text,
    textAlign: "center",
    marginBottom: SPACING.xs,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    textAlign: "center",
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  rejectionBox: {
    width: "100%",
    backgroundColor: `${COLORS.danger}10`,
    borderWidth: 1,
    borderColor: `${COLORS.danger}35`,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  rejectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  rejectionTitle: {
    ...TYPOGRAPHY.caption,
    fontWeight: "800",
    color: COLORS.danger,
  },
  rejectionReason: {
    ...TYPOGRAPHY.small,
    color: COLORS.text,
    lineHeight: 18,
  },
  docGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    width: "100%",
    marginBottom: SPACING.md,
  },
  docChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  docChipGood: {
    backgroundColor: COLORS.successLight,
    borderColor: "#A7F3D0",
  },
  docChipBad: {
    backgroundColor: COLORS.dangerLight,
    borderColor: "#FECACA",
  },
  docChipText: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.warningDark,
  },
  timelineBox: {
    width: "100%",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  timelineDivider: {
    width: 2,
    height: 14,
    backgroundColor: COLORS.border,
    marginLeft: 8,
    marginVertical: 2,
  },
  timelineTextDone: {
    ...TYPOGRAPHY.small,
    color: COLORS.text,
    fontWeight: "600",
  },
  timelineText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
  },
  snapshotBox: {
    width: "100%",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    gap: 6,
  },
  snapshotRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  snapshotKey: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
  },
  snapshotVal: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
  },
  actionContainer: {
    width: "100%",
    gap: 10,
  },
  btn: {
    width: "100%",
  },
  logoutBtn: {
    paddingVertical: SPACING.sm,
    alignItems: "center",
  },
  logoutText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textTertiary,
    fontWeight: "600",
  },
});
