import React, { useEffect, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";

interface OtpInputModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (otp: string) => Promise<void>;
  onResendOtp?: () => Promise<{ ok: boolean; cooldownSeconds?: number; error?: string }>;
  sendingOtp?: boolean;
  loading?: boolean;
  serviceTitle?: string;
  errorMessage?: string | null;
}

export const OtpInputModal: React.FC<OtpInputModalProps> = ({
  visible,
  onClose,
  onSubmit,
  onResendOtp,
  sendingOtp = false,
  loading = false,
  serviceTitle = "Service",
  errorMessage,
}) => {
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(30);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setOtp("");
      setLocalError(null);
      setResendInfo(null);
      return;
    }
    setCooldown(30);
  }, [visible]);

  useEffect(() => {
    if (!visible || cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [visible, cooldown]);

  const handleVerify = () => {
    if (otp.length !== 4 || loading) return;
    setLocalError(null);
    void onSubmit(otp);
  };

  const handleResend = async () => {
    if (!onResendOtp || cooldown > 0 || sendingOtp || loading) return;
    setLocalError(null);
    setResendInfo(null);
    const res = await onResendOtp();
    if (res.ok) {
      setCooldown(res.cooldownSeconds || 30);
      setResendInfo("Fresh OTP sent to the customer's app & notification.");
      setOtp("");
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleClose = () => {
    if (loading) return;
    setOtp("");
    onClose();
  };

  const displayError = localError || errorMessage;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.overlay}
      >
        <View style={styles.container}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <Ionicons name="key-outline" size={24} color={COLORS.primary} />
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.title}>Enter Customer Start OTP</Text>
          <Text style={styles.subtitle}>
            We notified the customer with a 4-digit start OTP for{" "}
            <Text style={{ fontWeight: "700", color: COLORS.text }}>{serviceTitle}</Text>.
            Ask them for the code shown in their Booking screen.
          </Text>

          <View style={styles.inputContainer}>
            <TextInput
              value={otp}
              onChangeText={(text) => {
                setLocalError(null);
                setOtp(text.replace(/\D/g, "").slice(0, 4));
              }}
              keyboardType="number-pad"
              placeholder="••••"
              placeholderTextColor={COLORS.textMuted}
              maxLength={4}
              style={styles.textInput}
              autoFocus
            />
          </View>

          {resendInfo ? (
            <View style={styles.infoBanner}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.successDark} />
              <Text style={styles.infoText}>{resendInfo}</Text>
            </View>
          ) : null}

          {displayError ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
              <Text style={styles.errorText}>{displayError}</Text>
            </View>
          ) : null}

          <View style={styles.actionRow}>
            <Button
              title="Cancel"
              onPress={handleClose}
              variant="outline"
              size="md"
              disabled={loading}
              style={{ flex: 1 }}
            />
            <Button
              title="Verify & Start Job"
              onPress={handleVerify}
              variant="primary"
              size="md"
              loading={loading}
              disabled={otp.length !== 4 || loading}
              style={{ flex: 1.6 }}
            />
          </View>

          {onResendOtp ? (
            <TouchableOpacity
              onPress={handleResend}
              disabled={cooldown > 0 || sendingOtp || loading}
              style={styles.resendBtn}
            >
              <Text
                style={[
                  styles.resendText,
                  (cooldown > 0 || sendingOtp) && { color: COLORS.textTertiary },
                ]}
              >
                {sendingOtp
                  ? "Sending OTP..."
                  : cooldown > 0
                    ? `Resend OTP in ${cooldown}s`
                    : "Didn't receive OTP? Resend OTP"}
              </Text>
            </TouchableOpacity>
          ) : null}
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
  container: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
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
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.sm,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  title: {
    ...TYPOGRAPHY.h2,
    color: COLORS.text,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  inputContainer: {
    marginVertical: SPACING.lg,
    alignItems: "center",
  },
  textInput: {
    width: "100%",
    height: 62,
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    fontSize: 30,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "center",
    letterSpacing: 14,
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.successLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  infoText: {
    ...TYPOGRAPHY.small,
    color: COLORS.successDark,
    fontWeight: "600",
    flex: 1,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  errorText: {
    ...TYPOGRAPHY.small,
    color: COLORS.dangerDark,
    fontWeight: "600",
    flex: 1,
  },
  actionRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  resendBtn: {
    marginTop: SPACING.md,
    alignItems: "center",
    paddingVertical: 6,
  },
  resendText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.primary,
  },
});
