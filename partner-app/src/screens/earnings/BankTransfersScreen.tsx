import React from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { EmptyState } from "../../components/common/EmptyState";
import type { BankTransferItem } from "./EarningsScreen";

export const BankTransfersScreen = ({ route, navigation }: any) => {
  const transfers: BankTransferItem[] = Array.isArray(route?.params?.transfers)
    ? route.params.transfers
    : [];

  return (
    <View style={styles.container}>
      <Header
        title="All Bank Transfers"
        subtitle="Payout requests & settlement transfers"
        showBack
        onBack={() => navigation.goBack()}
      />

      <FlatList
        data={transfers}
        keyExtractor={(item) => item.id}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => navigation.navigate("BankTransferDetail", { transfer: item })}
            style={styles.row}
            activeOpacity={0.78}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.dateTitle}>{item.dateLabel}</Text>
              <Text
                style={[
                  styles.statusSub,
                  item.status === "Success"
                    ? { color: COLORS.successDark }
                    : item.status === "Declined"
                      ? { color: COLORS.dangerDark }
                      : { color: COLORS.warningDark },
                ]}
              >
                {item.status} · {item.title}
              </Text>
            </View>
            <View style={styles.rightCol}>
              <Text style={styles.amount}>₹{item.amount.toFixed(2)}</Text>
              <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="business-outline"
            title="No Bank Transfers Found"
            subtitle="Once you withdraw earnings from your wallet, each bank transfer will be listed here."
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  listContent: { padding: SPACING.md, gap: SPACING.xs, flexGrow: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.card,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.xs,
  },
  dateTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 15, color: COLORS.text },
  statusSub: { ...TYPOGRAPHY.small, fontSize: 12, fontWeight: "600", marginTop: 2 },
  rightCol: { flexDirection: "row", alignItems: "center", gap: 6 },
  amount: { ...TYPOGRAPHY.bodyBold, fontSize: 15, color: COLORS.text },
});
