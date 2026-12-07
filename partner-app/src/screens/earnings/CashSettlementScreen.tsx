import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  Image,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useWallet } from "../../context/WalletContext";
import { useAuth } from "../../context/AuthContext";
import { PartnerApi } from "../../services/apiClient";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { Button } from "../../components/common/Button";
import { DocumentUploader } from "../../components/common/DocumentUploader";

export const CashSettlementScreen = ({ navigation }: any) => {
  const { wallet, submitSettlementProof, refreshWallet } = useWallet();
  const { user } = useAuth();

  const dueRupees = wallet.totalCashDueRupees || wallet.todayCashDueRupees || 0;
  const info = wallet.companySettlementInfo;

  const [amountInput, setAmountInput] = useState(dueRupees > 0 ? String(Math.round(dueRupees)) : "");
  const [utrRef, setUtrRef] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountRupees = Number(amountInput) || 0;
  const isValid = amountRupees > 0 && utrRef.trim().length >= 5;

  const handleOnlineWalletPay = async () => {
    const payAmtPaise = Math.round((amountRupees > 0 ? amountRupees : dueRupees) * 100);
    if (payAmtPaise <= 0) {
      setError("Enter a valid positive settlement amount first.");
      return;
    }
    setPayLoading(true);
    setError(null);
    try {
      const orderRes: any = await PartnerApi.createWalletPayOrder(payAmtPaise);
      if (orderRes?.checkoutUrl) {
        await Linking.openURL(orderRes.checkoutUrl);
      } else {
        Alert.alert(
          "Online Order Created",
          `Razorpay Order ${orderRes?.orderId || ""} ready. Pay via Admin UPI/QR below and submit UTR if needed.`,
        );
      }
      await refreshWallet();
    } catch (err: any) {
      setError(err?.message || "Could not launch Razorpay wallet settlement.");
    } finally {
      setPayLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (amountRupees <= 0) {
      setError("Enter the exact settled amount (> ₹0).");
      return;
    }
    if (utrRef.trim().length < 5) {
      setError("Please enter a valid 6+ character UTR / Transaction Reference ID.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await submitSettlementProof({
        amountPaise: Math.round(amountRupees * 100),
        paymentReference: utrRef.trim(),
        proofUrl: proofUrl.trim() || undefined,
      });

      if (res.success) {
        Alert.alert(
          "Remittance Submitted",
          "Your cash settlement proof has been uploaded. Operations team will verify and clear your ledger balance.",
          [{ text: "OK", onPress: () => navigation.goBack() }],
        );
      } else {
        setError(res.error || "Could not submit remittance.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.container}
    >
      <Header
        title="Cash Settlement"
        subtitle="Remit Cash Commission Dues"
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.duesCard}>
          <Text style={styles.duesLabel}>PENDING COMMISSION DUES</Text>
          <Text style={styles.duesAmount}>₹{dueRupees.toFixed(2)}</Text>
          <Text style={styles.duesHint}>
            {dueRupees > 0
              ? "Remit collected company commission via UPI/Bank transfer or pay online."
              : "You have no outstanding cash dues for today."}
          </Text>
        </View>

        {/* Configured Company Payment Coordinates */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Pay to {info?.companyName || "Repair Series"}
          </Text>

          {info?.paymentQrUrl ? (
            <Image
              source={{ uri: info.paymentQrUrl }}
              style={styles.companyQr}
              resizeMode="contain"
            />
          ) : null}

          {info?.upiId ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankKey}>Company UPI ID</Text>
              <Text style={styles.bankVal}>{info.upiId}</Text>
            </View>
          ) : null}
          {info?.bankName ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankKey}>Bank Name</Text>
              <Text style={styles.bankVal}>{info.bankName}</Text>
            </View>
          ) : null}
          {info?.accountNumber ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankKey}>Account Number</Text>
              <Text style={styles.bankVal}>{info.accountNumber}</Text>
            </View>
          ) : null}
          {info?.ifscCode ? (
            <View style={styles.bankRow}>
              <Text style={styles.bankKey}>IFSC Code</Text>
              <Text style={styles.bankVal}>{info.ifscCode}</Text>
            </View>
          ) : null}

          {!info?.upiId && !info?.paymentQrUrl && !info?.accountNumber ? (
            <Text style={styles.missingConfigHint}>
              Company UPI / Bank details are managed in Admin Platform Settings. Use Razorpay Wallet
              Pay below or contact support for current remittance details.
            </Text>
          ) : null}

          <Button
            title="Pay Dues via Razorpay Checkout"
            onPress={handleOnlineWalletPay}
            loading={payLoading}
            disabled={dueRupees <= 0 && amountRupees <= 0}
            variant="outline"
            size="md"
            style={{ marginTop: SPACING.md }}
          />
        </View>

        {/* Remittance Proof Form */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Submit Manual UTR Remittance Proof</Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              Settled Amount (₹) <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 500"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="numeric"
              value={amountInput}
              onChangeText={(t) => {
                setError(null);
                setAmountInput(t.replace(/[^\d.]/g, ""));
              }}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              UTR / Transaction Reference <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 423912839120"
              placeholderTextColor={COLORS.textMuted}
              value={utrRef}
              onChangeText={(text) => {
                setError(null);
                setUtrRef(text);
              }}
            />
          </View>

          <View style={styles.fieldGroup}>
            <DocumentUploader
              label="Transfer Screenshot / Receipt (Optional)"
              description="Upload screenshot showing UTR & amount"
              value={proofUrl}
              required={false}
              uploadKind="settlement-proof"
              ownerId={user?.uid}
              onUpload={setProofUrl}
              onRemove={() => setProofUrl("")}
            />
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Button
            title="Submit Remittance Proof"
            onPress={handleSubmit}
            loading={loading}
            disabled={!isValid}
            size="lg"
            style={styles.submitBtn}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.md, paddingBottom: SPACING.xxxl },
  duesCard: {
    backgroundColor: COLORS.secondary,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    alignItems: "center",
    marginBottom: SPACING.md,
  },
  duesLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: "#FFE4E6",
    fontWeight: "800",
    letterSpacing: 1,
  },
  duesAmount: { ...TYPOGRAPHY.h1, fontSize: 32, color: "#FFFFFF", marginVertical: 4 },
  duesHint: { ...TYPOGRAPHY.caption, color: "#FECDD3", textAlign: "center", lineHeight: 18 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  cardTitle: { ...TYPOGRAPHY.h3, fontSize: 15, color: COLORS.text, marginBottom: SPACING.md },
  companyQr: { width: 170, height: 170, alignSelf: "center", marginBottom: SPACING.md },
  bankRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  bankKey: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, fontWeight: "600" },
  bankVal: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  missingConfigHint: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    lineHeight: 18,
    backgroundColor: COLORS.backgroundSecondary,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  fieldGroup: { marginBottom: SPACING.md },
  inputLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.text,
    fontWeight: "700",
    marginBottom: 6,
  },
  required: { color: COLORS.danger },
  input: {
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.text,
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
  errorText: { ...TYPOGRAPHY.small, color: COLORS.dangerDark, fontWeight: "600", flex: 1 },
  submitBtn: { marginTop: SPACING.xs },
});
