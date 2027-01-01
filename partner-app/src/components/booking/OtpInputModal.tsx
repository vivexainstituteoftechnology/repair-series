import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { useLanguage } from "../../context/LanguageContext";

interface OtpInputModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (otp: string) => Promise<void>;
  onResendOtp?: () => Promise<{ ok: boolean; cooldownSeconds?: number; error?: string }>;
  onRequestFallback?: (lastFourDigits: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onVerifyAdminCode?: (code: string) => Promise<{ ok: boolean; error?: string }>;
  fallbackPendingStatus?: string | null;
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
  onRequestFallback,
  onVerifyAdminCode,
  fallbackPendingStatus,
  sendingOtp = false,
  loading = false,
  serviceTitle = "Service",
  errorMessage,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"otp" | "fallback_phone" | "fallback_admin">("otp");
  const [otp, setOtp] = useState("");
  const [lastFour, setLastFour] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [cooldown, setCooldown] = useState(30);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<string | null>(null);
  const [fallbackBusy, setFallbackBusy] = useState(false);
  const [fallbackSentMsg, setFallbackSentMsg] = useState<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(Math.max(0, e.endCoordinates?.height || 0));
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      setMode("otp");
      setOtp("");
      setLastFour("");
      setAdminCode("");
      setLocalError(null);
      setResendInfo(null);
      setFallbackSentMsg(null);
      setFallbackBusy(false);
      return;
    }
    setCooldown(30);
  }, [visible]);

  useEffect(() => {
    if (!visible || cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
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

  const handleRequestCustomerFallback = async () => {
    if (!onRequestFallback || lastFour.length !== 4 || fallbackBusy) return;
    setLocalError(null);
    setFallbackSentMsg(null);
    setFallbackBusy(true);
    try {
      const res = await onRequestFallback(lastFour);
      if (res.ok) {
        setFallbackSentMsg(
          res.message ||
            "Confirmation request sent to customer's app. Wait for customer to confirm job start.",
        );
      } else {
        setLocalError(res.error || "Could not verify phone digits.");
      }
    } catch (err: any) {
      setLocalError(err?.message || "Could not send fallback request.");
    } finally {
      setFallbackBusy(false);
    }
  };

  const handleSubmitAdminCode = async () => {
    if (!onVerifyAdminCode || adminCode.length !== 6 || fallbackBusy) return;
    setLocalError(null);
    setFallbackBusy(true);
    try {
      const res = await onVerifyAdminCode(adminCode);
      if (!res.ok) {
        setLocalError(res.error || "Invalid admin verification code.");
      }
    } catch (err: any) {
      setLocalError(err?.message || "Could not verify admin code.");
    } finally {
      setFallbackBusy(false);
    }
  };

  const handleClose = () => {
    if (loading || fallbackBusy) return;
    setOtp("");
    onClose();
  };

  const displayError = localError || errorMessage;
  const isAwaitingCustomer =
    String(fallbackPendingStatus || "").toUpperCase() === "PENDING_CUSTOMER_APPROVAL" ||
    Boolean(fallbackSentMsg);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[
          styles.overlay,
          Platform.OS === "android" && keyboardHeight > 0
            ? { paddingBottom: keyboardHeight }
            : null,
        ]}
      >
        <View style={styles.container}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <Ionicons
                name={mode === "otp" ? "key-outline" : "shield-checkmark-outline"}
                size={24}
                color={COLORS.primary}
              />
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: SPACING.sm }}
          >
            {mode === "otp" ? (
              <>
                <Text style={styles.title}>{t("jobDetail.otpTitle")}</Text>
                <Text style={styles.subtitle}>
                  {t("jobDetail.otpSubtitle", { service: serviceTitle })}
                </Text>

                {sendingOtp ? (
                  <View style={styles.infoBanner}>
                    <ActivityIndicator size="small" color={COLORS.primary} />
                    <Text style={[styles.infoText, { color: COLORS.primaryDark }]}>
                      Sending Start OTP to customer...
                    </Text>
                  </View>
                ) : null}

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
                    title={t("common.cancel")}
                    onPress={handleClose}
                    variant="outline"
                    size="md"
                    disabled={loading}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title={t("jobDetail.otpVerifyBtn")}
                    onPress={handleVerify}
                    variant="primary"
                    size="md"
                    loading={loading}
                    disabled={otp.length !== 4 || loading}
                    style={{ flex: 1.6 }}
                  />
                </View>

                <View style={styles.secondaryLinksRow}>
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
                          ? t("common.loading")
                          : cooldown > 0
                            ? `${t("jobDetail.otpResend")} (${cooldown}s)`
                            : t("jobDetail.otpResend")}
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {onRequestFallback || onVerifyAdminCode ? (
                    <TouchableOpacity
                      onPress={() => {
                        setLocalError(null);
                        setMode(onRequestFallback ? "fallback_phone" : "fallback_admin");
                      }}
                      style={styles.fallbackLinkBtn}
                    >
                      <Text style={styles.fallbackLinkText}>OTP nahi mila?</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </>
            ) : mode === "fallback_phone" ? (
              <>
                <Text style={styles.title}>Secure OTP Fallback</Text>
                <Text style={styles.subtitle}>
                  Customer ke registered phone ke last 4 digits enter karein. Job tabhi start hogi jab customer apne app me confirm karega.
                </Text>

                {isAwaitingCustomer ? (
                  <View style={styles.waitingCard}>
                    <Ionicons name="phone-portrait-outline" size={26} color={COLORS.primary} />
                    <Text style={styles.waitingTitle}>Waiting for Customer Confirmation</Text>
                    <Text style={styles.waitingSub}>
                      {fallbackSentMsg ||
                        "Confirmation request sent to customer's app. Job will start automatically once customer approves."}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.inputContainer}>
                    <TextInput
                      value={lastFour}
                      onChangeText={(text) => {
                        setLocalError(null);
                        setLastFour(text.replace(/\D/g, "").slice(0, 4));
                      }}
                      keyboardType="number-pad"
                      placeholder="Last 4 digits"
                      placeholderTextColor={COLORS.textMuted}
                      maxLength={4}
                      style={[styles.textInput, { fontSize: 22, letterSpacing: 6 }]}
                      autoFocus
                    />
                  </View>
                )}

                {displayError ? (
                  <View style={styles.errorBanner}>
                    <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                    <Text style={styles.errorText}>{displayError}</Text>
                  </View>
                ) : null}

                <View style={styles.actionRow}>
                  <Button
                    title="Back to OTP"
                    onPress={() => {
                      setLocalError(null);
                      setMode("otp");
                    }}
                    variant="outline"
                    size="md"
                    disabled={fallbackBusy}
                    style={{ flex: 1 }}
                  />
                  {!isAwaitingCustomer ? (
                    <Button
                      title="Send Request"
                      onPress={() => void handleRequestCustomerFallback()}
                      variant="primary"
                      size="md"
                      loading={fallbackBusy}
                      disabled={lastFour.length !== 4 || fallbackBusy}
                      style={{ flex: 1.5 }}
                    />
                  ) : null}
                </View>

                {onVerifyAdminCode ? (
                  <TouchableOpacity
                    onPress={() => {
                      setLocalError(null);
                      setMode("fallback_admin");
                    }}
                    style={styles.switchOptionBtn}
                  >
                    <Text style={styles.switchOptionText}>
                      Customer app unavailable? Use Admin 6-digit Code
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </>
            ) : (
              <>
                <Text style={styles.title}>Admin Verification Code</Text>
                <Text style={styles.subtitle}>
                  Admin dwara issue kiya gaya single-use 6-digit verification code enter karein. Ye code sirf is booking ke liye valid hai.
                </Text>

                <View style={styles.inputContainer}>
                  <TextInput
                    value={adminCode}
                    onChangeText={(text) => {
                      setLocalError(null);
                      setAdminCode(text.replace(/\D/g, "").slice(0, 6));
                    }}
                    keyboardType="number-pad"
                    placeholder="••••••"
                    placeholderTextColor={COLORS.textMuted}
                    maxLength={6}
                    style={[styles.textInput, { fontSize: 26, letterSpacing: 8 }]}
                    autoFocus
                  />
                </View>

                {displayError ? (
                  <View style={styles.errorBanner}>
                    <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                    <Text style={styles.errorText}>{displayError}</Text>
                  </View>
                ) : null}

                <View style={styles.actionRow}>
                  <Button
                    title="Back"
                    onPress={() => {
                      setLocalError(null);
                      setMode(onRequestFallback ? "fallback_phone" : "otp");
                    }}
                    variant="outline"
                    size="md"
                    disabled={fallbackBusy}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Verify Code"
                    onPress={() => void handleSubmitAdminCode()}
                    variant="primary"
                    size="md"
                    loading={fallbackBusy}
                    disabled={adminCode.length !== 6 || fallbackBusy}
                    style={{ flex: 1.5 }}
                  />
                </View>
              </>
            )}
          </ScrollView>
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
    maxHeight: "88%",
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
  secondaryLinksRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: SPACING.md,
    paddingHorizontal: 2,
  },
  resendBtn: {
    paddingVertical: 6,
  },
  resendText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.primary,
  },
  fallbackLinkBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  fallbackLinkText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
  },
  waitingCard: {
    marginVertical: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#F5C29B",
    alignItems: "center",
    gap: 6,
  },
  waitingTitle: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.primaryDark,
    textAlign: "center",
  },
  waitingSub: {
    ...TYPOGRAPHY.small,
    color: COLORS.text,
    textAlign: "center",
    lineHeight: 17,
  },
  switchOptionBtn: {
    marginTop: SPACING.md,
    alignItems: "center",
    paddingVertical: 6,
  },
  switchOptionText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.primaryDark,
    textDecorationLine: "underline",
  },
});
