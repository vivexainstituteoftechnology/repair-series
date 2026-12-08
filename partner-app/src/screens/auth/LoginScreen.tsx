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
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../../components/common/Button";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { APP_INFO } from "../../config/env";

type LoginMode = "password" | "otp";

export const LoginScreen = ({ navigation }: any) => {
  const { t } = useLanguage();
  const {
    loginWithPassword,
    sendLoginOtp,
    verifyLoginOtp,
    sendPasswordReset,
    authError,
  } = useAuth();

  const [mode, setMode] = useState<LoginMode>("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const cleanIdentifier = identifier.trim();
  const isPhoneInput = /^\d{10}$/.test(cleanIdentifier.replace(/\D/g, "")) && !cleanIdentifier.includes("@");
  const hasValidIdentifier = cleanIdentifier.includes("@")
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanIdentifier)
    : cleanIdentifier.replace(/\D/g, "").length === 10;

  const handlePasswordLogin = async () => {
    if (!hasValidIdentifier) {
      setError("Enter a valid 10-digit mobile number or registered email address.");
      return;
    }
    if (password.length < 6) {
      setError("Enter your password (at least 6 characters).");
      return;
    }

    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const normalized = isPhoneInput
        ? cleanIdentifier.replace(/\D/g, "").slice(-10)
        : cleanIdentifier.toLowerCase();
      const res = await loginWithPassword(normalized, password);
      if (!res.success) {
        if (res.code === "PASSWORD_NOT_SET") {
          setError(res.error || "Please sign in with Email OTP or complete Partner Registration.");
        } else {
          setError(res.error || "Sign in failed. Please check your credentials.");
        }
      }
    } catch (err: any) {
      setError(err?.message || "Unable to sign in right now.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    if (!hasValidIdentifier) {
      setError("Enter your 10-digit mobile number or registered email.");
      return;
    }
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const normalized = isPhoneInput
        ? cleanIdentifier.replace(/\D/g, "").slice(-10)
        : cleanIdentifier.toLowerCase();
      const res = await sendLoginOtp(normalized);
      if (!res.ok) {
        setError(res.error || "Could not send verification OTP.");
        return;
      }
      setOtpSent(true);
      setMaskedEmail(res.maskedEmail || "");
      setCooldown(res.cooldownSeconds || 45);
      setOtp("");
      setInfo(
        res.maskedEmail
          ? `6-digit verification code sent to ${res.maskedEmail}`
          : "Verification code sent to your registered email.",
      );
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
      const normalized = isPhoneInput
        ? cleanIdentifier.replace(/\D/g, "").slice(-10)
        : cleanIdentifier.toLowerCase();
      const res = await verifyLoginOtp(normalized, cleanOtp);
      if (!res.success) {
        setError(res.error || "Invalid or expired OTP.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!cleanIdentifier.includes("@")) {
      Alert.alert(
        "Enter Registered Email",
        "Enter your registered email address in the top field, then tap Forgot Password to receive a reset link (or use Email OTP).",
      );
      return;
    }
    setLoading(true);
    const res = await sendPasswordReset(cleanIdentifier);
    setLoading(false);
    if (res.ok) {
      setInfo(`Password reset link sent to ${cleanIdentifier.toLowerCase()}. Check your inbox.`);
      setError(null);
    } else {
      setError(res.error || "Could not send password reset email.");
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
        {/* Top Brand Banner */}
        <View style={styles.brandContainer}>
          <View style={styles.logoCircle}>
            <Ionicons name="construct" size={34} color={COLORS.primary} />
          </View>
          <Text style={styles.brandTitle}>
            Repair<Text style={{ color: COLORS.primary }}>Series</Text>
          </Text>
          <View style={styles.partnerBadge}>
            <Text style={styles.partnerBadgeText}>PARTNER APP</Text>
          </View>
          <Text style={styles.brandSubtitle}>
            Doorstep appliance repair & service partner operations
          </Text>
        </View>

        {/* Login Form Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Partner Sign In</Text>
          <Text style={styles.cardSubtext}>
            Sign in with your registered mobile number or email to manage jobs,
            earnings, and KYC status.
          </Text>

          {/* Auth Method Toggle */}
          <View style={styles.modeTabs}>
            <TouchableOpacity
              onPress={() => {
                setMode("password");
                setError(null);
                setInfo(null);
              }}
              style={[styles.modeTab, mode === "password" && styles.modeTabActive]}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === "password" && styles.modeTabTextActive,
                ]}
              >
                Password Login
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setMode("otp");
                setError(null);
                setInfo(null);
              }}
              style={[styles.modeTab, mode === "otp" && styles.modeTabActive]}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === "otp" && styles.modeTabTextActive,
                ]}
              >
                Email OTP
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Mobile Number or Email</Text>
          <View style={styles.inputWrapper}>
            <View style={styles.inputPrefix}>
              <Ionicons
                name={cleanIdentifier.includes("@") ? "mail-outline" : "call-outline"}
                size={18}
                color={COLORS.textSecondary}
              />
            </View>
            <TextInput
              style={styles.textInput}
              placeholder="9876543210 or partner@email.com"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              value={identifier}
              onChangeText={(text) => {
                setError(null);
                setOtpSent(false);
                setIdentifier(text);
              }}
            />
          </View>

          {mode === "password" ? (
            <>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Password</Text>
                <TouchableOpacity onPress={handleForgotPassword}>
                  <Text style={styles.forgotLink}>Forgot Password?</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.inputWrapper}>
                <View style={styles.inputPrefix}>
                  <Ionicons name="lock-closed-outline" size={18} color={COLORS.textSecondary} />
                </View>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter your password"
                  placeholderTextColor={COLORS.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={(text) => {
                    setError(null);
                    setPassword(text);
                  }}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((v) => !v)}
                  style={styles.eyeBtn}
                >
                  <Ionicons
                    name={showPassword ? "eye-off-outline" : "eye-outline"}
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
              </View>
            </>
          ) : otpSent ? (
            <>
              <Text style={styles.label}>
                6-Digit OTP {maskedEmail ? `(${maskedEmail})` : ""}
              </Text>
              <View style={styles.inputWrapper}>
                <View style={styles.inputPrefix}>
                  <Ionicons name="key-outline" size={18} color={COLORS.primary} />
                </View>
                <TextInput
                  style={[styles.textInput, { letterSpacing: 6, fontSize: 18 }]}
                  placeholder="••••••"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={otp}
                  onChangeText={(t) => {
                    setError(null);
                    setOtp(t.replace(/\D/g, "").slice(0, 6));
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

          {mode === "password" ? (
            <Button
              title="Sign In to Partner Portal"
              onPress={handlePasswordLogin}
              loading={loading}
              disabled={!hasValidIdentifier || password.length < 6}
              size="lg"
              style={styles.submitBtn}
            />
          ) : !otpSent ? (
            <Button
              title="Send Verification OTP"
              onPress={handleSendOtp}
              loading={loading}
              disabled={!hasValidIdentifier}
              size="lg"
              style={styles.submitBtn}
            />
          ) : (
            <View style={{ gap: 10 }}>
              <Button
                title="Verify OTP & Sign In"
                onPress={handleVerifyOtp}
                loading={loading}
                disabled={otp.replace(/\D/g, "").length !== 6}
                size="lg"
              />
              <TouchableOpacity
                disabled={cooldown > 0 || loading}
                onPress={handleSendOtp}
                style={{ alignItems: "center", paddingVertical: 6 }}
              >
                <Text
                  style={[
                    styles.forgotLink,
                    cooldown > 0 && { color: COLORS.textMuted },
                  ]}
                >
                  {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend Verification OTP"}
                </Text>
              </TouchableOpacity>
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
                  initialPhone: isPhoneInput ? cleanIdentifier.replace(/\D/g, "").slice(-10) : "",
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
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 2,
    borderColor: "#F5C29B",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.sm,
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
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadowDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  cardHeading: {
    ...TYPOGRAPHY.h2,
    color: COLORS.text,
    marginBottom: 4,
  },
  cardSubtext: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  modeTabs: {
    flexDirection: "row",
    backgroundColor: COLORS.backgroundSecondary,
    padding: 4,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: RADIUS.sm,
  },
  modeTabActive: {
    backgroundColor: COLORS.card,
    elevation: 1,
  },
  modeTabText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.textSecondary,
  },
  modeTabTextActive: {
    color: COLORS.primaryDark,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 6,
  },
  forgotLink: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.primary,
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.backgroundSecondary,
    overflow: "hidden",
    marginBottom: SPACING.md,
  },
  inputPrefix: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 13,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  textInput: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "600",
    color: COLORS.text,
  },
  eyeBtn: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.successLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
    gap: 6,
  },
  infoText: {
    ...TYPOGRAPHY.small,
    color: COLORS.successDark,
    fontWeight: "600",
    flex: 1,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
    gap: 6,
  },
  errorText: {
    ...TYPOGRAPHY.small,
    color: COLORS.dangerDark,
    fontWeight: "600",
    flex: 1,
  },
  submitBtn: {
    marginTop: 2,
  },
  registerPrompt: {
    marginTop: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    alignItems: "center",
  },
  registerPromptText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginBottom: 4,
  },
  registerLink: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  registerLinkText: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.primary,
    fontSize: 13,
  },
  footer: {
    marginTop: SPACING.xl,
    alignItems: "center",
  },
  footerText: {
    ...TYPOGRAPHY.small,
    color: COLORS.textMuted,
  },
  versionText: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
