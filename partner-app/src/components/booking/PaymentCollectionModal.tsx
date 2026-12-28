import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { BookingDoc } from "../../types/booking";
import { PartnerApi } from "../../services/apiClient";

type PayMethodTab = "qr" | "upi" | "cash";

interface PaymentCollectionModalProps {
  visible: boolean;
  booking: BookingDoc;
  onClose: () => void;
  onCollectCash: (bookingId: string, amount: number) => Promise<{ ok: boolean; error?: string }>;
  onPaymentConfirmed: () => void;
}

export const PaymentCollectionModal: React.FC<PaymentCollectionModalProps> = ({
  visible,
  booking,
  onClose,
  onCollectCash,
  onPaymentConfirmed,
}) => {
  const [tab, setTab] = useState<PayMethodTab>("qr");
  const [busy, setBusy] = useState(false);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intent, setIntent] = useState<{
    amount: number;
    merchantName: string;
    merchantVpa?: string;
    qrImageUrl?: string;
    qrPayload?: string;
    paymentUrl?: string;
    upiUri?: string;
    orderId?: string;
  } | null>(null);
  const [cashConfirmedStep, setCashConfirmedStep] = useState(false);

  const originalAmount = Number(booking.originalBookingAmount ?? booking.servicePrice ?? booking.amount ?? 0);
  const mainAmount = Number(booking.servicePrice ?? booking.amount ?? 0);
  const addedServicesAmount = Number(booking.addedServicesAmount || 0);
  const sparePartsAmount = Number(booking.sparePartValue || 0);
  const discountAmount = Number(booking.discountAmount || 0);
  const convenienceFee = Number(booking.convenienceFee || 0);
  const finalPayable =
    Number(booking.payment?.amount) ||
    Number(booking.quotedFinalAmount ?? booking.customerTotal ?? booking.amount ?? 0) ||
    Math.max(0, mainAmount + addedServicesAmount + sparePartsAmount + convenienceFee - discountAmount);

  const partnerEarning =
    Number(booking.financeSnapshot?.technicianFinalEarning ?? booking.partnerPayout ?? booking.technicianPayout) ||
    Math.round((mainAmount + addedServicesAmount + sparePartsAmount) * 0.7);
  const commissionDue = Math.max(0, Math.round(finalPayable - partnerEarning));

  const checkStatus = useCallback(
    async (silent = false) => {
      if (!silent) setPolling(true);
      try {
        const res = await PartnerApi.getBookingPaymentStatus(booking.id);
        if (res.paid) {
          onPaymentConfirmed();
          onClose();
          Alert.alert(
            "Payment Verified",
            `₹${res.amount} verified via ${res.method || "Online"}. Invoice is ready cleanly in Customer App.`,
          );
          return true;
        }
        if (!silent) {
          Alert.alert(
            "Awaiting Confirmation",
            "Customer payment has not settled on Razorpay yet. Ask customer to complete payment and check again.",
          );
        }
        return false;
      } catch (err: any) {
        if (!silent) {
          setError(err?.message || "Could not verify payment status.");
        }
        return false;
      } finally {
        if (!silent) setPolling(false);
      }
    },
    [booking.id, onClose, onPaymentConfirmed],
  );

  // Automatic polling while QR / UPI intent is active (capped at ~5 minutes to avoid endless background traffic)
  useEffect(() => {
    if (!visible || !intent || tab === "cash") return;
    let attempts = 0;
    const MAX_ATTEMPTS = 66;
    const interval = setInterval(() => {
      attempts += 1;
      if (attempts > MAX_ATTEMPTS) {
        clearInterval(interval);
        setError("Polling timed out after 5 minutes. Tap 'Verify Payment Status Now' once the customer pays.");
        return;
      }
      void checkStatus(true);
    }, 4500);
    return () => clearInterval(interval);
  }, [visible, intent, tab, checkStatus]);

  useEffect(() => {
    if (!visible) {
      setIntent(null);
      setError(null);
      setCashConfirmedStep(false);
    }
  }, [visible]);

  const handleGenerateQrOrUpi = async (mode: "qr" | "upi") => {
    setBusy(true);
    setError(null);
    try {
      const res = await PartnerApi.createBookingPaymentIntent({
        bookingId: booking.id,
        mode,
      });
      if (res.status === "PAID" || res.status === "CASH_COLLECTED") {
        onPaymentConfirmed();
        onClose();
        return;
      }
      setIntent({
        amount: res.amount,
        merchantName: res.merchantName,
        merchantVpa: res.merchantVpa,
        qrImageUrl: res.qrImageUrl,
        qrPayload: res.qrPayload,
        paymentUrl: res.paymentUrl,
        upiUri: res.upiUri,
        orderId: res.orderId,
      });
      if (mode === "upi") {
        const target = res.paymentUrl || res.upiUri;
        if (target) {
          await Linking.openURL(target).catch(() => {
            setError("No UPI app / browser handler available. Customer can scan QR or pay via link.");
          });
        }
      }
    } catch (err: any) {
      setError(err?.message || "Unable to initialize online payment.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCash = async () => {
    setBusy(true);
    setError(null);
    const res = await onCollectCash(booking.id, finalPayable);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || "Could not record cash collection.");
      return;
    }
    onPaymentConfirmed();
    onClose();
    Alert.alert(
      "Cash Collected & Job Completed",
      `₹${finalPayable} recorded as cash collected. Company share (₹${commissionDue}) debited from wallet.`,
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Collect Customer Payment</Text>
              <Text style={styles.subtitle}>
                Booking #{booking.bookingCode || booking.id.slice(0, 8).toUpperCase()}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Bill Summary Card */}
            <View style={styles.billCard}>
              <View style={styles.billRow}>
                <Text style={styles.billKey}>Original Service</Text>
                <Text style={styles.billVal}>₹{originalAmount}</Text>
              </View>
              {mainAmount !== originalAmount ? (
                <View style={styles.billRow}>
                  <Text style={styles.billKey}>Updated Service</Text>
                  <Text style={styles.billVal}>₹{mainAmount}</Text>
                </View>
              ) : null}
              {addedServicesAmount > 0 ? (
                <View style={styles.billRow}>
                  <Text style={styles.billKey}>Additional Services</Text>
                  <Text style={styles.billVal}>₹{addedServicesAmount}</Text>
                </View>
              ) : null}
              {sparePartsAmount > 0 ? (
                <View style={styles.billRow}>
                  <Text style={styles.billKey}>Spare Parts</Text>
                  <Text style={styles.billVal}>₹{sparePartsAmount}</Text>
                </View>
              ) : null}
              {convenienceFee > 0 ? (
                <View style={styles.billRow}>
                  <Text style={styles.billKey}>Platform &amp; Convenience Fee</Text>
                  <Text style={styles.billVal}>₹{convenienceFee}</Text>
                </View>
              ) : null}
              {discountAmount > 0 ? (
                <View style={styles.billRow}>
                  <Text style={[styles.billKey, { color: COLORS.successDark }]}>Discount</Text>
                  <Text style={[styles.billVal, { color: COLORS.successDark }]}>-₹{discountAmount}</Text>
                </View>
              ) : null}
              <View style={styles.divider} />
              <View style={styles.billRow}>
                <Text style={styles.payableLabel}>Final Customer Payable</Text>
                <Text style={styles.payableAmount}>₹{finalPayable}</Text>
              </View>
            </View>

            {/* 3 Payment Method Tabs */}
            <View style={styles.tabRow}>
              {[
                { key: "qr" as const, label: "QR Code", icon: "qr-code-outline" },
                { key: "upi" as const, label: "UPI App", icon: "phone-portrait-outline" },
                { key: "cash" as const, label: "Cash", icon: "cash-outline" },
              ].map((m) => {
                const active = tab === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    onPress={() => {
                      setTab(m.key);
                      setError(null);
                      setCashConfirmedStep(false);
                    }}
                    style={[styles.tabPill, active && styles.tabPillActive]}
                  >
                    <Ionicons
                      name={m.icon as any}
                      size={16}
                      color={active ? "#FFFFFF" : COLORS.textSecondary}
                    />
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Option B: QR Code */}
            {tab === "qr" ? (
              <View style={styles.methodBox}>
                {!intent ? (
                  <>
                    <Text style={styles.methodDesc}>
                      Generate an authorized Razorpay payment QR for ₹{finalPayable}. Your wallet
                      will automatically be credited once Razorpay verifies the transaction.
                    </Text>
                    <Button
                      title={`Generate ₹${finalPayable} Payment QR`}
                      variant="primary"
                      size="lg"
                      loading={busy}
                      onPress={() => handleGenerateQrOrUpi("qr")}
                    />
                  </>
                ) : (
                  <View style={{ alignItems: "center", gap: 10 }}>
                    <Text style={styles.merchantHeader}>
                      Authorized Merchant: {intent.merchantName}
                    </Text>
                    {intent.qrImageUrl ? (
                      <Image
                        source={{ uri: intent.qrImageUrl }}
                        style={styles.qrImage}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={styles.qrFallbackBox}>
                        <Ionicons name="qr-code" size={56} color={COLORS.primary} />
                        <Text style={styles.qrAmountTag}>₹{intent.amount}</Text>
                        {intent.paymentUrl ? (
                          <Button
                            title="Open Payment Checkout Page"
                            variant="outline"
                            size="sm"
                            onPress={() => void Linking.openURL(intent.paymentUrl!)}
                          />
                        ) : null}
                      </View>
                    )}
                    <View style={styles.pollingRow}>
                      <ActivityIndicator size="small" color={COLORS.primary} />
                      <Text style={styles.pollingText}>
                        Listening for server payment confirmation...
                      </Text>
                    </View>
                    <Button
                      title="Verify Payment Status Now"
                      variant="outline"
                      size="md"
                      loading={polling}
                      onPress={() => void checkStatus(false)}
                      style={{ width: "100%" }}
                    />
                  </View>
                )}
              </View>
            ) : null}

            {/* Option A: UPI App */}
            {tab === "upi" ? (
              <View style={styles.methodBox}>
                <Text style={styles.methodDesc}>
                  Launch customer payment link or UPI intent for exact amount ₹{finalPayable}.
                  Booking only completes after verified server confirmation.
                </Text>
                <Button
                  title={intent ? "Re-open Payment Link / UPI" : `Launch UPI Payment (₹${finalPayable})`}
                  variant="primary"
                  size="lg"
                  loading={busy}
                  onPress={() => handleGenerateQrOrUpi("upi")}
                />
                {intent ? (
                  <Button
                    title="Verify UPI Payment Status"
                    variant="outline"
                    size="md"
                    loading={polling}
                    onPress={() => void checkStatus(false)}
                    style={{ marginTop: 10 }}
                  />
                ) : null}
              </View>
            ) : null}

            {/* Option C: Cash Collected */}
            {tab === "cash" ? (
              <View style={styles.methodBox}>
                <View style={styles.cashSplitInfo}>
                  <View style={styles.billRow}>
                    <Text style={styles.billKey}>Cash to collect from customer</Text>
                    <Text style={styles.billVal}>₹{finalPayable}</Text>
                  </View>
                  <View style={styles.billRow}>
                    <Text style={styles.billKey}>Your net earning kept</Text>
                    <Text style={[styles.billVal, { color: COLORS.successDark }]}>
                      ₹{partnerEarning}
                    </Text>
                  </View>
                  <View style={styles.billRow}>
                    <Text style={styles.billKey}>Company commission wallet debit</Text>
                    <Text style={[styles.billVal, { color: COLORS.dangerDark }]}>
                      -₹{commissionDue}
                    </Text>
                  </View>
                </View>

                {!cashConfirmedStep ? (
                  <Button
                    title={`Cash Collected (₹${finalPayable})`}
                    variant="primary"
                    size="lg"
                    onPress={() => setCashConfirmedStep(true)}
                  />
                ) : (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.confirmWarning}>
                      Confirm you received ₹{finalPayable} in cash. ₹{commissionDue} company share
                      will be deducted from your Partner Wallet.
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <Button
                        title="Back"
                        variant="outline"
                        size="md"
                        disabled={busy}
                        onPress={() => setCashConfirmedStep(false)}
                        style={{ flex: 1 }}
                      />
                      <Button
                        title="Confirm & Complete Job"
                        variant="success"
                        size="md"
                        loading={busy}
                        onPress={handleConfirmCash}
                        style={{ flex: 2 }}
                      />
                    </View>
                  </View>
                )}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    maxHeight: "90%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.md,
  },
  title: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text },
  subtitle: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  billCard: {
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    gap: 6,
  },
  billRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  billKey: { ...TYPOGRAPHY.small, color: COLORS.textSecondary },
  billVal: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.text },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 4 },
  payableLabel: { ...TYPOGRAPHY.bodyBold, color: COLORS.text },
  payableAmount: { ...TYPOGRAPHY.h2, fontSize: 20, color: COLORS.primaryDark },
  tabRow: { flexDirection: "row", gap: 8, marginBottom: SPACING.md },
  tabPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  tabText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.textSecondary },
  tabTextActive: { color: "#FFFFFF" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.dangerLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  errorText: { ...TYPOGRAPHY.small, color: COLORS.dangerDark, fontWeight: "600", flex: 1 },
  methodBox: {
    backgroundColor: COLORS.cardSecondary,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  methodDesc: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  merchantHeader: { ...TYPOGRAPHY.bodyBold, color: COLORS.text },
  qrImage: {
    width: 210,
    height: 210,
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.md,
  },
  qrFallbackBox: {
    width: "100%",
    padding: SPACING.lg,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    gap: 8,
  },
  qrAmountTag: { ...TYPOGRAPHY.h1, fontSize: 24, color: COLORS.primaryDark },
  pollingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  pollingText: { ...TYPOGRAPHY.small, color: COLORS.primaryDark, fontWeight: "600" },
  cashSplitInfo: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  confirmWarning: {
    ...TYPOGRAPHY.small,
    color: COLORS.dangerDark,
    fontWeight: "600",
    marginBottom: 4,
  },
});
