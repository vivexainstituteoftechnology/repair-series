import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../../components/common/Button";
import { BrandLogo } from "../../components/common/BrandLogo";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { APP_INFO } from "../../config/env";

/**
 * Partner App Authentication — Phone Number + OTP ONLY.
 * Email/Password and Email-identifier login options have been removed.
 * Existing approved partner accounts remain linked by registered 10-digit phone number.
 */
export const LoginScreen = ({ navigation }: any) => {
  const { t } = useLanguage();
  const { sendLoginOtp, verifyLoginOtp, authError } = useAuth();

  const [phone, setPhone] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [maskedTarget, setMaskedTarget] = useState("");
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const cleanPhone = phone.replace(/\D/g, "").slice(-10);
  const hasValidPhone = cleanPhone.length === 10 && /^[6-9]/.test(cleanPhone);

  const handleSendOtp = async () => {
    if (!hasValidPhone) {
      setError("Enter a valid 10-digit registered Indian mobile number.");
      return;
    }
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await sendLoginOtp(cleanPhone);
      if (!res.ok) {
        setError(res.error || "Could not send verification OTP. Please try again.");
        return;
      }
      setOtpSent(true);
      setMaskedTarget(res.maskedEmail || `+91 ••••••${cleanPhone.slice(-4)}`);
      setCooldown(res.cooldownSeconds || 45);
      setOtp("");
      setInfo(
        res.maskedEmail
          ? `6-digit OTP sent to your registered email (${res.maskedEmail}). Check Inbox or Spam.`
          : "6-digit verification OTP sent to your registered partner email.",
      );
    } catch (err: any) {
      setError(err?.message || "Network error while sending OTP. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanOtp = otp.replace(/\D/g, "");
    if (cleanOtp.length !== 6) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await verifyLoginOtp(cleanPhone, cleanOtp);
      if (!res.success) {
        setError(res.error || "Invalid or expired OTP. Please retry.");
      }
    } catch (err: any) {
      setError(err?.message || "Could not verify OTP. Please retry.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Brand Header with Dynamic 512×512 PNG Logo */}
          <View style={styles.brandContainer}>
            <BrandLogo size={72} style={{ marginBottom: SPACING.sm }} />
            <Text style={styles.brandTitle}>
              Repair<Text style={{ color: COLORS.primary }}>Series</Text>
            </Text>
            <View style={styles.partnerBadge}>
              <Text style={styles.partnerBadgeText}>PARTNER APP</Text>
            </View>
            <Text style={styles.brandSubtitle}>
              Sign in securely with your registered mobile number (OTP sent to your linked email)
            </Text>
          </View>

          {/* Phone + OTP Login Card */}
          <View style={styles.card}>
            <Text style={styles.cardHeading}>Partner Sign In</Text>
            <Text style={styles.cardSubtext}>
              Enter your 10-digit registered mobile number. We will send a 6-digit verification
              code to the email address linked to your partner account.
            </Text>

            <Text style={styles.label}>Mobile Number</Text>
            <View style={styles.inputWrapper}>
              <View style={styles.countryPrefix}>
                <Text style={styles.countryCode}>+91</Text>
              </View>
              <TextInput
                style={styles.textInput}
                placeholder="9876543210"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
                maxLength={10}
                editable={!loading}
                value={cleanPhone}
                onChangeText={(text) => {
                  setError(null);
                  setInfo(null);
                  setOtpSent(false);
                  setOtp("");
                  setPhone(text.replace(/\D/g, "").slice(0, 10));
                }}
              />
              {cleanPhone.length > 0 ? (
                <TouchableOpacity
                  onPress={() => {
                    setPhone("");
                    setOtpSent(false);
                    setOtp("");
                    setError(null);
                    setInfo(null);
                  }}
                  style={styles.clearBtn}
                  accessibilityLabel="Clear mobile number"
                >
                  <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>

            {otpSent ? (
              <>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>6-Digit OTP</Text>
                  <Text style={styles.targetHint} numberOfLines={1}>
                    {maskedTarget}
                  </Text>
                </View>
                <View style={styles.inputWrapper}>
                  <View style={styles.inputPrefix}>
                    <Ionicons name="key-outline" size={18} color={COLORS.primary} />
                  </View>
                  <TextInput
                    style={[styles.textInput, styles.otpInput]}
                    placeholder="••••••"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="number-pad"
                    maxLength={6}
                    editable={!loading}
                    value={otp}
                    onChangeText={(val) => {
                      setError(null);
                      setOtp(val.replace(/\D/g, "").slice(0, 6));
                    }}
                  />
                </View>
              </>
            ) : null}

            {info ? (
              <View style={styles.infoBox}>
                <Ionicons name="checkmark-circle" size={16} color={COLORS.successDark} />
                <Text style={styles.infoText}>{info}</Text>
              </View>
            ) : null}

            {error || authError ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                <Text style={styles.errorText}>{error || authError}</Text>
              </View>
            ) : null}

            {!otpSent ? (
              <Button
                title="Send OTP"
                onPress={handleSendOtp}
                loading={loading}
                disabled={!hasValidPhone}
                size="lg"
                style={styles.submitBtn}
              />
            ) : (
              <View style={{ gap: 10, marginTop: SPACING.md }}>
                <Button
                  title="Verify OTP & Sign In"
                  onPress={handleVerifyOtp}
                  loading={loading}
                  disabled={otp.replace(/\D/g, "").length !== 6}
                  size="lg"
                />
                <View style={styles.resendRow}>
                  <TouchableOpacity
                    disabled={cooldown > 0 || loading}
                    onPress={handleSendOtp}
                    style={{ paddingVertical: 6 }}
                  >
                    <Text
                      style={[
                        styles.resendLink,
                        cooldown > 0 && { color: COLORS.textMuted },
                      ]}
                    >
                      {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={loading}
                    onPress={() => {
                      setOtpSent(false);
                      setOtp("");
                      setInfo(null);
                      setError(null);
                    }}
                    style={{ paddingVertical: 6 }}
                  >
                    <Text style={styles.changePhoneLink}>Change Number</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={styles.registerPrompt}>
              <Text style={styles.registerPromptText}>
                New service partner on Repair Series?
              </Text>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() =>
                  navigation.navigate("Register", {
                    initialPhone: hasValidPhone ? cleanPhone : "",
                  })
                }
                style={styles.registerLink}
              >
                <Text style={styles.registerLinkText}>
                  {t("auth.registerCta")} →
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              Service coverage: {APP_INFO.operatingCities.join(" · ")}
            </Text>
            <Text style={styles.versionText}>Version {APP_INFO.version}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xl,
    justifyContent: "center",
  },
  brandContainer: {
    alignItems: "center",
    marginBottom: SPACING.xl,
  },
  brandTitle: {
    ...TYPOGRAPHY.h1,
    fontSize: 27,
    color: COLORS.text,
  },
  partnerBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    marginTop: 4,
    borderWidth: 1,
    borderColor: "#E08A4C",
  },
  partnerBadgeText: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.primaryDark,
    letterSpacing: 1,
  },
  brandSubtitle: {
    ...TYPOGRAPHY.caption,
    textAlign: "center",
    color: COLORS.textSecondary,
    marginTop: SPACING.xs,
    maxWidth: 280,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  cardHeading: {
    ...TYPOGRAPHY.h2,
    color: COLORS.text,
  },
  cardSubtext: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 4,
    marginBottom: SPACING.md,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: SPACING.sm,
  },
  label: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 6,
    marginTop: SPACING.xs,
  },
  targetHint: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    maxWidth: "60%",
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    minHeight: 50,
  },
  countryPrefix: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    backgroundColor: "#F1F5F9",
  },
  countryCode: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  inputPrefix: {
    paddingLeft: 14,
    paddingRight: 8,
  },
  textInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text,
  },
  otpInput: {
    letterSpacing: 6,
    fontSize: 20,
    fontWeight: "800",
  },
  clearBtn: {
    paddingHorizontal: 12,
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: SPACING.md,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.successDark,
    fontWeight: "600",
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: SPACING.md,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.danger,
    fontWeight: "600",
  },
  submitBtn: {
    marginTop: SPACING.md,
  },
  resendRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 4,
  },
  resendLink: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.primary,
  },
  changePhoneLink: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textSecondary,
  },
  registerPrompt: {
    marginTop: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    alignItems: "center",
  },
  registerPromptText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  registerLink: {
    marginTop: 6,
    paddingVertical: 4,
  },
  registerLinkText: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.primary,
  },
  footer: {
    alignItems: "center",
    marginTop: SPACING.lg,
    gap: 4,
  },
  footerText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
  },
  versionText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textMuted,
  },
});
