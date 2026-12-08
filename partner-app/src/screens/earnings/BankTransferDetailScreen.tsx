import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import type { BankTransferItem } from "./EarningsScreen";

export const BankTransferDetailScreen = ({ route, navigation }: any) => {
  const transfer: BankTransferItem = route?.params?.transfer || {
    id: "payout",
    title: "Payout Summary",
    dateLabel: "Recent",
    amount: 0,
    status: "Pending",
    cashCollected: 0,
    walletAdded: 0,
    netJobValue: 0,
    commissionDeducted: 0,
  };

  return (
    <View style={styles.container}>
      <Header
        title={transfer.dateLabel}
        subtitle={transfer.title}
        showBack
        onBack={() => navigation.goBack()}
        rightAction={
          <TouchableOpacity
            onPress={() => navigation.navigate("PartnerSupport")}
            style={styles.helpBtn}
          >
            <Ionicons name="help-circle-outline" size={16} color={COLORS.text} />
            <Text style={styles.helpBtnText}>Help</Text>
          </TouchableOpacity>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Total Payout Hero */}
        <View style={styles.heroCard}>
          <Text style={styles.heroAmount}>₹{transfer.amount.toFixed(2)}</Text>
          <Text style={styles.heroCaption}>Total Payout</Text>

          <View style={styles.splitGrid}>
            <View style={styles.splitBox}>
              <Ionicons name="business-outline" size={18} color={COLORS.primaryDark} />
              <Text style={styles.splitVal}>₹{transfer.amount.toFixed(2)}</Text>
              <Text style={styles.splitLabel}>Bank Transfer</Text>
            </View>
            <View style={styles.splitBox}>
              <Ionicons name="wallet-outline" size={18} color={COLORS.textSecondary} />
              <Text style={styles.splitVal}>₹{transfer.cashCollected.toFixed(0)}</Text>
              <Text style={styles.splitLabel}>Cash collected</Text>
            </View>
            <View style={styles.splitBox}>
              <Ionicons name="add-circle-outline" size={18} color={COLORS.successDark} />
              <Text style={styles.splitVal}>₹{transfer.walletAdded.toFixed(0)}</Text>
              <Text style={styles.splitLabel}>Wallet settlement</Text>
            </View>
          </View>

          <View style={styles.statusBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>
                {transfer.status === "Success"
                  ? "Transfer credited"
                  : `Transfer status: ${transfer.status}`}
              </Text>
              <Text style={styles.statusDate}>{transfer.dateLabel}</Text>
            </View>
            <Ionicons
              name={transfer.status === "Success" ? "checkmark-circle" : "time-outline"}
              size={20}
              color={transfer.status === "Success" ? COLORS.successDark : COLORS.warningDark}
            />
          </View>
        </View>

        {/* Settlement Summary */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>Settlement summary</Text>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Your earnings</Text>
            <Text style={styles.summaryVal}>₹{transfer.netJobValue.toFixed(2)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Platform commission</Text>
            <Text style={[styles.summaryVal, { color: COLORS.dangerDark }]}>
              -₹{transfer.commissionDeducted.toFixed(2)}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryRow}>
            <Text style={styles.totalKey}>Total payout</Text>
            <Text style={styles.totalVal}>₹{transfer.amount.toFixed(2)}</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.md, gap: SPACING.md },
  helpBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  helpBtnText: { fontSize: 12, fontWeight: "700", color: COLORS.text },
  heroCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  heroAmount: { ...TYPOGRAPHY.h1, fontSize: 28, color: COLORS.text },
  heroCaption: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 2 },
  splitGrid: {
    flexDirection: "row",
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  splitBox: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  splitVal: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text, marginTop: 8 },
  splitLabel: { ...TYPOGRAPHY.small, fontSize: 11, color: COLORS.textSecondary, marginTop: 2 },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  statusTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.text },
  statusDate: { ...TYPOGRAPHY.small, fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  summaryCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  summaryTitle: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text, marginBottom: SPACING.md },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  summaryKey: { ...TYPOGRAPHY.body, fontSize: 14, color: COLORS.textSecondary },
  summaryVal: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  divider: { height: 1, backgroundColor: COLORS.borderLight, marginVertical: SPACING.sm },
  totalKey: { ...TYPOGRAPHY.bodyBold, fontSize: 15, color: COLORS.text },
  totalVal: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.primaryDark },
});
