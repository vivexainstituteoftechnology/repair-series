import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { BookingDoc } from "../../types/booking";
import { useLanguage } from "../../context/LanguageContext";
import { Button } from "../common/Button";
import {
  startIncomingJobVibration,
  stopIncomingJobVibration,
} from "../../services/notificationService";

interface IncomingJobAlertModalProps {
  visible: boolean;
  booking: BookingDoc | null;
  onAccept: (bookingId: string) => Promise<boolean>;
  onDecline: (bookingId: string) => Promise<boolean>;
  onViewDetails: (bookingId: string) => void;
  onDismiss: () => void;
}

export const IncomingJobAlertModal: React.FC<IncomingJobAlertModalProps> = ({
  visible,
  booking,
  onAccept,
  onDecline,
  onViewDetails,
  onDismiss,
}) => {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState<"accept" | "decline" | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible || !booking) {
      stopIncomingJobVibration();
      return;
    }

    startIncomingJobVibration();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.12,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();

    return () => {
      loop.stop();
      stopIncomingJobVibration();
    };
  }, [visible, booking?.id, pulseAnim]);

  if (!booking) return null;

  const bookingAmount = Number(
    booking.quotedFinalAmount ??
      booking.customerTotal ??
      booking.servicePrice ??
      booking.amount ??
      0,
  );

  const handleAccept = async () => {
    setSubmitting("accept");
    stopIncomingJobVibration();
    try {
      const ok = await onAccept(booking.id);
      if (ok) {
        onDismiss();
        onViewDetails(booking.id);
      }
    } finally {
      setSubmitting(null);
    }
  };

  const handleDecline = async () => {
    setSubmitting("decline");
    stopIncomingJobVibration();
    try {
      await onDecline(booking.id);
      onDismiss();
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Top Call-style Ringing Header */}
          <View style={styles.ringHeader}>
            <Animated.View style={[styles.ringPulse, { transform: [{ scale: pulseAnim }] }]}>
              <View style={styles.ringCore}>
                <Ionicons name="notifications" size={32} color="#FFFFFF" />
              </View>
            </Animated.View>
            <Text style={styles.alertTag}>{t("status.newRequest")}</Text>
            <Text style={styles.bookingCode}>
              #{booking.bookingCode || booking.id.slice(0, 8).toUpperCase()}
            </Text>
          </View>

          {/* Service & Booking Amount Summary */}
          <View style={styles.body}>
            <View style={styles.earningPill}>
              <Text style={styles.earningLabel}>{t("jobDetail.bookingAmount")}</Text>
              <Text style={styles.earningValue}>₹{bookingAmount}</Text>
            </View>

            <Text style={styles.serviceName} numberOfLines={2}>
              {booking.serviceName || "Home Appliance Service"}
            </Text>
            {booking.categoryName ? (
              <Text style={styles.categoryChip}>{booking.categoryName}</Text>
            ) : null}

            <View style={styles.metaList}>
              <View style={styles.metaRow}>
                <Ionicons name="location" size={16} color={COLORS.primary} />
                <Text style={styles.metaText} numberOfLines={2}>
                  {booking.address?.city || booking.address?.line1 || booking.customerAddress || "Customer doorstep"}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="calendar" size={16} color={COLORS.primary} />
                <Text style={styles.metaText}>
                  {booking.scheduledDate || t("common.today")} · {booking.scheduledTime || ""}
                </Text>
              </View>
            </View>

            <View style={styles.actions}>
              <Button
                title={t("jobDetail.acceptJob")}
                variant="primary"
                size="lg"
                loading={submitting === "accept"}
                disabled={submitting !== null}
                onPress={handleAccept}
                icon={<Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />}
              />

              <View style={styles.secondaryRow}>
                <Button
                  title={t("common.view")}
                  variant="outline"
                  size="md"
                  disabled={submitting !== null}
                  onPress={() => {
                    stopIncomingJobVibration();
                    onDismiss();
                    onViewDetails(booking.id);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  title={t("jobDetail.decline")}
                  variant="danger"
                  size="md"
                  loading={submitting === "decline"}
                  disabled={submitting !== null}
                  onPress={handleDecline}
                  style={{ flex: 1 }}
                />
              </View>

              <TouchableOpacity
                onPress={() => {
                  stopIncomingJobVibration();
                  onDismiss();
                }}
                style={styles.muteLink}
              >
                <Text style={styles.muteText}>Silence ringtone & review later</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    justifyContent: "flex-end",
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    overflow: "hidden",
    elevation: 16,
  },
  ringHeader: {
    backgroundColor: COLORS.primaryDark,
    alignItems: "center",
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.lg,
  },
  ringPulse: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "rgba(253, 231, 221, 0.25)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.sm,
  },
  ringCore: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  alertTag: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    fontWeight: "800",
    color: "#FDE7DD",
    letterSpacing: 1.5,
  },
  bookingCode: {
    ...TYPOGRAPHY.h2,
    color: "#FFFFFF",
    marginTop: 2,
  },
  body: {
    padding: SPACING.lg,
  },
  earningPill: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#E08A4C",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  earningLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.primaryDark,
  },
  earningValue: {
    ...TYPOGRAPHY.h2,
    fontSize: 20,
    color: COLORS.primaryDark,
  },
  serviceName: {
    ...TYPOGRAPHY.h2,
    fontSize: 19,
    color: COLORS.text,
  },
  categoryChip: {
    ...TYPOGRAPHY.small,
    color: COLORS.primary,
    fontWeight: "700",
    marginTop: 2,
  },
  metaList: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
    gap: 8,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  metaText: {
    ...TYPOGRAPHY.caption,
    fontWeight: "600",
    color: COLORS.text,
    flex: 1,
  },
  actions: {
    marginTop: SPACING.lg,
    gap: SPACING.sm,
  },
  secondaryRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  muteLink: {
    alignItems: "center",
    paddingTop: SPACING.xs,
  },
  muteText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    fontWeight: "600",
  },
});
