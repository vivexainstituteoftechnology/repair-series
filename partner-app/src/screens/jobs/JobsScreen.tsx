import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useBookings } from "../../context/BookingContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { BookingCard } from "../../components/booking/BookingCard";
import { EmptyState } from "../../components/common/EmptyState";
import { Header } from "../../components/common/Header";
import { BookingDoc } from "../../types/booking";

type JobsTab = "Active" | "Requests" | "Upcoming" | "Paused" | "History" | "Cancelled";

const TABS: Array<{ key: JobsTab; label: string }> = [
  { key: "Active", label: "Active" },
  { key: "Requests", label: "New" },
  { key: "Upcoming", label: "Upcoming" },
  { key: "Paused", label: "Paused" },
  { key: "History", label: "Completed" },
  { key: "Cancelled", label: "Cancelled" },
];

export const JobsScreen = ({ navigation, route }: any) => {
  const {
    activeJobs,
    incomingRequests,
    upcomingJobs,
    pausedJobs,
    completedJobs,
    cancelledJobs,
    acceptBooking,
    declineBooking,
    refreshBookings,
  } = useBookings();

  const [selectedTab, setSelectedTab] = useState<JobsTab>(
    route?.params?.initialTab || (incomingRequests.length > 0 ? "Requests" : "Active"),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (route?.params?.initialTab) {
      setSelectedTab(route.params.initialTab);
    }
  }, [route?.params?.initialTab]);

  const countsByTab: Record<JobsTab, number> = {
    Active: activeJobs.length,
    Requests: incomingRequests.length,
    Upcoming: upcomingJobs.length,
    Paused: pausedJobs.length,
    History: completedJobs.length,
    Cancelled: cancelledJobs.length,
  };

  const rawList = useMemo(() => {
    switch (selectedTab) {
      case "Requests":
        return incomingRequests;
      case "Upcoming":
        return upcomingJobs;
      case "Paused":
        return pausedJobs;
      case "History":
        return completedJobs;
      case "Cancelled":
        return cancelledJobs;
      case "Active":
      default:
        return activeJobs;
    }
  }, [
    selectedTab,
    activeJobs,
    incomingRequests,
    upcomingJobs,
    pausedJobs,
    completedJobs,
    cancelledJobs,
  ]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rawList;
    return rawList.filter((b) => {
      const target = [
        b.bookingCode,
        b.id,
        b.serviceName,
        b.customerName,
        b.address?.city,
        b.address?.line1,
        b.customerAddress,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return target.includes(q);
    });
  }, [rawList, searchQuery]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshBookings();
    setRefreshing(false);
  }, [refreshBookings]);

  const renderItem = useCallback(
    ({ item }: { item: BookingDoc }) => (
      <BookingCard
        booking={item}
        onPress={() => navigation.navigate("JobDetail", { bookingId: item.id })}
        onAccept={selectedTab === "Requests" ? () => void acceptBooking(item.id) : undefined}
        onDecline={selectedTab === "Requests" ? () => void declineBooking(item.id) : undefined}
      />
    ),
    [navigation, selectedTab, acceptBooking, declineBooking],
  );

  return (
    <View style={styles.container}>
      <Header
        title="My Jobs"
        subtitle="Manage requests, ongoing work, paused visits & history"
      />

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons
          name="search-outline"
          size={18}
          color={COLORS.textSecondary}
          style={styles.searchIcon}
        />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search booking #, service, customer, area..."
          placeholderTextColor={COLORS.textTertiary}
          style={styles.searchInput}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <Ionicons name="close-circle" size={18} color={COLORS.textTertiary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Filter Pills */}
      <View style={styles.tabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContainer}
        >
          {TABS.map((t) => {
            const active = selectedTab === t.key;
            const cnt = countsByTab[t.key];
            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => setSelectedTab(t.key)}
                style={[styles.tab, active && styles.tabActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t.label}
                  {cnt > 0 ? ` (${cnt})` : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Virtualized Jobs List */}
      <FlatList
        data={filteredList}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            icon="briefcase-outline"
            title={`No ${TABS.find((x) => x.key === selectedTab)?.label || ""} Bookings`}
            subtitle={
              selectedTab === "Requests"
                ? "Stay Online from Dashboard to receive instant job requests in your category."
                : "Bookings in this stage will appear here automatically."
            }
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchIcon: {
    marginRight: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.text,
  },
  tabsWrapper: {
    paddingVertical: SPACING.sm,
  },
  tabsContainer: {
    paddingHorizontal: SPACING.md,
    gap: 8,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tabActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  tabText: {
    ...TYPOGRAPHY.small,
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: "700",
  },
  tabTextActive: {
    color: "#FFFFFF",
  },
  listContent: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xxxl,
    flexGrow: 1,
  },
});
