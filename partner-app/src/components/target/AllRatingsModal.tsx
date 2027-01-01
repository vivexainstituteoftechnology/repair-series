import React, { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { PartnerReviewItem } from "../../services/partnerMetrics";

interface AllRatingsModalProps {
  visible: boolean;
  reviews: PartnerReviewItem[];
  onClose: () => void;
}

const FILTER_OPTIONS = [
  { key: "all", label: "Sari ratings", score: null },
  { key: "1", label: "1", score: 1 },
  { key: "1.5", label: "1.5", score: 1.5 },
  { key: "2", label: "2", score: 2 },
  { key: "3", label: "3", score: 3 },
  { key: "4", label: "4", score: 4 },
  { key: "5", label: "5", score: 5 },
] as const;

export const AllRatingsModal: React.FC<AllRatingsModalProps> = ({
  visible,
  reviews,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [activeFilter, setActiveFilter] = useState<string>("all");

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: reviews.length };
    for (const opt of FILTER_OPTIONS) {
      if (opt.score == null) continue;
      map[opt.key] = reviews.filter((r) => Math.round(r.rating * 2) / 2 === opt.score).length;
    }
    return map;
  }, [reviews]);

  const filtered = useMemo(() => {
    if (activeFilter === "all") return reviews;
    const score = Number(activeFilter);
    return reviews.filter((r) => Math.round(r.rating * 2) / 2 === score);
  }, [reviews, activeFilter]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 12) }]}>
        {/* Top Bar with Close Button & Horizontal Filter Pills */}
        <View style={styles.topRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {FILTER_OPTIONS.map((opt) => {
              const selected = activeFilter === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => setActiveFilter(opt.key)}
                  activeOpacity={0.75}
                  style={[styles.filterPill, selected && styles.filterPillActive]}
                >
                  {opt.score != null ? (
                    <Ionicons
                      name="star"
                      size={12}
                      color={selected ? COLORS.text : COLORS.textSecondary}
                    />
                  ) : null}
                  <Text
                    style={[styles.filterPillText, selected && styles.filterPillTextActive]}
                  >
                    {opt.score == null
                      ? opt.label
                      : `${opt.label} (${counts[opt.key] ?? 0})`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityLabel="Close ratings list"
            hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
          >
            <Ionicons name="close" size={22} color={COLORS.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.divider} />

        {/* Heading */}
        <Text style={styles.heading}>Sari ratings ({filtered.length})</Text>

        {/* Reviews FlatList */}
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={styles.itemSep} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="star-outline" size={34} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>Is filter mein koi rating nahi hai</Text>
              <Text style={styles.emptySub}>
                Doosra star filter chunein ya naye customer reviews ka intezaar karein.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isGood = item.rating >= 4;
            return (
              <View style={styles.reviewItem}>
                <View style={styles.reviewHeader}>
                  <View style={styles.avatar}>
                    <Ionicons name="person" size={20} color="#94A3B8" />
                  </View>
                  <Text style={styles.customerName} numberOfLines={1}>
                    Verified customer
                  </Text>
                  <View style={styles.scoreWrap}>
                    <Ionicons
                      name="star"
                      size={13}
                      color={isGood ? "#059669" : "#D97706"}
                    />
                    <Text
                      style={[
                        styles.scoreText,
                        { color: isGood ? "#059669" : "#B45309" },
                      ]}
                    >
                      {item.rating}
                    </Text>
                  </View>
                </View>

                {item.comment ? (
                  <Text style={styles.commentText}>{item.comment}</Text>
                ) : null}
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: SPACING.md,
    paddingRight: SPACING.sm,
    paddingBottom: SPACING.sm,
    gap: 8,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: SPACING.xs,
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  filterPillActive: {
    borderColor: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#475569",
  },
  filterPillTextActive: {
    color: "#0F172A",
    fontWeight: "700",
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    height: 1,
    backgroundColor: "#F1F5F9",
  },
  heading: {
    ...TYPOGRAPHY.h2,
    fontSize: 22,
    fontWeight: "800",
    color: "#0F172A",
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  listContent: {
    paddingHorizontal: SPACING.md,
  },
  itemSep: {
    height: 1,
    backgroundColor: "#F1F5F9",
  },
  reviewItem: {
    paddingVertical: 14,
  },
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  customerName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
  },
  scoreWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  scoreText: {
    fontSize: 14,
    fontWeight: "700",
  },
  commentText: {
    marginTop: 8,
    marginLeft: 52,
    fontSize: 13.5,
    lineHeight: 19,
    color: "#334155",
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 48,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 15,
    color: COLORS.text,
    marginTop: 10,
  },
  emptySub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginTop: 4,
  },
});
