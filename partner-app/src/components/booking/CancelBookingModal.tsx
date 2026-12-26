import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";

export const PARTNER_CANCEL_REASONS = [
  "Personal emergency",
  "Vehicle/transport issue",
  "Health issue",
  "Unable to reach customer location",
  "Incorrect service assignment",
  "Other",
] as const;

interface CancelBookingModalProps {
  visible: boolean;
  bookingCode?: string;
  serviceName?: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (payload: { reason: string; details?: string }) => Promise<void>;
}

export const CancelBookingModal: React.FC<CancelBookingModalProps> = ({
  visible,
  bookingCode,
  serviceName,
  loading = false,
  onClose,
  onConfirm,
}) => {
  const [step, setStep] = useState<"reason" | "confirm">("reason");
  const [selectedReason, setSelectedReason] = useState<string>("");
  const [details, setDetails] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setStep("reason");
      setSelectedReason("");
      setDetails("");
      setError(null);
    }
  }, [visible]);

  const handleNext = () => {
    if (!selectedReason) {
      setError("Please select a cancellation reason.");
      return;
    }
    if (selectedReason === "Other" && details.trim().length < 5) {
      setError("Please enter a short explanation (at least 5 characters).");
      return;
    }
    setError(null);
    setStep("confirm");
  };

  const handleFinalConfirm = async () => {
    if (loading) return;
    setError(null);
    try {
      await onConfirm({
        reason: selectedReason,
        ...(selectedReason === "Other" ? { details: details.trim() } : {}),
      });
    } catch (err: any) {
      setError(err?.message || "Could not cancel booking.");
      Alert.alert("Cancellation Failed", err?.message || "Could not cancel booking.");
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <Ionicons name="close-circle-outline" size={24} color={COLORS.dangerDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>
                {step === "reason" ? "Cancel Booking" : "Confirm Cancellation"}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {bookingCode ? `#${bookingCode}` : "Booking"}
                {serviceName ? ` · ${serviceName}` : ""}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (!loading) onClose();
              }}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {step === "reason" ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: SPACING.sm }}
              style={{ maxHeight: 340 }}
            >
              <Text style={styles.prompt}>
                Select the reason you cannot attend this booking:
              </Text>
              {PARTNER_CANCEL_REASONS.map((reason) => {
                const active = selectedReason === reason;
                return (
                  <TouchableOpacity
                    key={reason}
                    onPress={() => {
                      setSelectedReason(reason);
                      setError(null);
                    }}
                    style={[styles.reasonRow, active && styles.reasonRowActive]}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={active ? "radio-button-on" : "radio-button-off"}
                      size={20}
                      color={active ? COLORS.dangerDark : COLORS.textTertiary}
                    />
                    <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                      {reason}
                    </Text>
                  </TouchableOpacity>
                );
              })}

              {selectedReason === "Other" ? (
                <View style={{ marginTop: 6 }}>
                  <Text style={styles.label}>Short explanation</Text>
                  <TextInput
                    value={details}
                    onChangeText={(txt) => {
                      setDetails(txt);
                      setError(null);
                    }}
                    placeholder="Briefly explain why you need to cancel..."
                    placeholderTextColor={COLORS.textTertiary}
                    multiline
                    maxLength={300}
                    style={styles.textArea}
                  />
                </View>
              ) : null}
            </ScrollView>
          ) : (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmHeading}>
                Are you sure you want to cancel this booking?
              </Text>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Selected Reason</Text>
                <Text style={styles.summaryValue}>{selectedReason}</Text>
                {selectedReason === "Other" && details.trim() ? (
                  <>
                    <Text style={[styles.summaryLabel, { marginTop: 8 }]}>Details</Text>
                    <Text style={styles.summaryValue}>{details.trim()}</Text>
                  </>
                ) : null}
              </View>
              <Text style={styles.warningNote}>
                The customer and Admin will be notified immediately. You will not be able to continue this job once cancelled.
              </Text>
            </View>
          )}

          {error ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={COLORS.dangerDark} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            {step === "reason" ? (
              <>
                <Button
                  title="Keep Booking"
                  variant="outline"
                  size="md"
                  disabled={loading}
                  onPress={onClose}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Continue"
                  variant="primary"
                  size="md"
                  onPress={handleNext}
                  style={{ flex: 1.2, backgroundColor: COLORS.dangerDark }}
                />
              </>
            ) : (
              <>
                <Button
                  title="Go Back"
                  variant="outline"
                  size="md"
                  disabled={loading}
                  onPress={() => setStep("reason")}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Yes, Cancel Job"
                  variant="primary"
                  size="md"
                  loading={loading}
                  disabled={loading}
                  onPress={() => void handleFinalConfirm()}
                  style={{ flex: 1.4, backgroundColor: COLORS.dangerDark }}
                />
              </>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: "center",
    marginBottom: SPACING.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.dangerLight,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { ...TYPOGRAPHY.h3, fontSize: 18, color: COLORS.text },
  subtitle: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 1 },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  prompt: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontWeight: "600",
    marginBottom: 4,
  },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.backgroundSecondary,
  },
  reasonRowActive: {
    borderColor: COLORS.dangerDark,
    backgroundColor: COLORS.dangerLight,
  },
  reasonText: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13.5,
    color: COLORS.text,
    flex: 1,
  },
  reasonTextActive: {
    color: COLORS.dangerDark,
  },
  label: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 4,
  },
  textArea: {
    minHeight: 76,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.background,
    padding: SPACING.sm,
    color: COLORS.text,
    fontSize: 13,
    textAlignVertical: "top",
  },
  confirmBox: {
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  confirmHeading: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 15,
    color: COLORS.text,
  },
  summaryCard: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    color: COLORS.dangerDark,
  },
  summaryValue: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.text,
    marginTop: 2,
  },
  warningNote: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.dangerLight,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginTop: SPACING.sm,
  },
  errorText: {
    ...TYPOGRAPHY.small,
    color: COLORS.dangerDark,
    fontWeight: "600",
    flex: 1,
  },
  actions: {
    flexDirection: "row",
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
});
