import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BookingDoc } from "../../types/booking";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { StatusBadge } from "./StatusBadge";
import { Button } from "../common/Button";
import { AppImage } from "../common/AppImage";
import { useLanguage } from "../../context/LanguageContext";
import { calculateDistanceKm, openMapsNavigation } from "../../services/locationService";
import {
  formatBookingDateTime,
  resolveBookingServicePresentation,
} from "../../utils/bookingDisplay";

interface BookingCardProps {
  booking: BookingDoc;
  onPress: () => void;
  onAccept?: () => void;
  onDecline?: () => void;
  partnerCoords?: { latitude: number; longitude: number } | null;
  loadingAccept?: boolean;
  loadingDecline?: boolean;
}

export const BookingCard: React.FC<BookingCardProps> = ({
  booking,
  onPress,
  onAccept,
  onDecline,
  partnerCoords,
  loadingAccept = false,
  loadingDecline = false,
}) => {
  const { t } = useLanguage();
  const isNewRequest =
    String(booking.assignmentStatus || "").toUpperCase() === "OFFERED" ||
    String(booking.assignmentStatus || "").toUpperCase() === "SEARCHING";

  const customerBill =
    Number(booking.quotedFinalAmount ?? booking.customerTotal ?? booking.amount ?? 0);
  const payout =
    Number(booking.partnerPayout ?? booking.technicianPayout) ||
    Math.round((Number(booking.amount || booking.customerTotal || 0) * 0.7));

  const destLat = booking.address?.lat ?? booking.address?.latitude ?? booking.latitude;
  const destLng = booking.address?.lng ?? booking.address?.longitude ?? booking.longitude;

  const distanceKm = calculateDistanceKm(
    partnerCoords?.latitude,
    partnerCoords?.longitude,
    destLat,
    destLng,
  );

  const addressLine =
    [
      booking.address?.line1,
      booking.address?.city,
      booking.address?.pincode,
    ]
      .filter(Boolean)
      .join(", ") || booking.customerAddress || "";

  const serviceMeta = resolveBookingServicePresentation(booking);
  const scheduleMeta = formatBookingDateTime(booking);
  const isCompleted =
    String(booking.status || "").toLowerCase() === "completed" ||
    String(booking.lifecycleStatus || "").toUpperCase() === "COMPLETED";

  const handleNavigate = () => {
    openMapsNavigation(addressLine, destLat, destLng).catch(() => {});
  };

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={[
        styles.card,
        isNewRequest && styles.newRequestCard,
      ]}
    >
      {/* Top Header Row */}
      <View style={styles.topRow}>
        <StatusBadge
          status={booking.status}
          lifecycleStatus={booking.lifecycleStatus}
          assignmentStatus={booking.assignmentStatus}
          size="sm"
        />
        <View style={styles.payoutBadge}>
          <Text style={styles.payoutLabel}>
            {isCompleted ? t("jobDetail.youWillGet") : t("jobDetail.bookingAmount")}
          </Text>
          <Text style={styles.payoutValue}>₹{isCompleted ? payout : customerBill}</Text>
        </View>
      </View>

      {/* Main Service Info */}
      <View style={styles.serviceRow}>
        {serviceMeta.imageUrl ? (
          <AppImage
            uri={serviceMeta.imageUrl}
            targetWidth={200}
            style={styles.serviceImage}
            fallbackIconName="build"
            fallbackIconSize={20}
            fallbackIconColor={COLORS.primary}
            componentName="BookingCard"
          />
        ) : (
          <View style={styles.servicePlaceholder}>
            <Ionicons name="build" size={20} color={COLORS.primary} />
          </View>
        )}
        <View style={styles.serviceDetails}>
          <Text style={styles.serviceTitle} numberOfLines={2}>
            {serviceMeta.displayTitle}
          </Text>
          <Text style={styles.customerName} numberOfLines={1}>
            {t("common.customer")}: {booking.customerName || t("common.customer")}
          </Text>
        </View>
      </View>

      {/* Divider */}
      <View style={styles.divider} />

      {/* Meta Info (Schedule & Location) */}
      <View style={styles.metaContainer}>
        <View style={styles.metaRow}>
          <Ionicons
            name="calendar-outline"
            size={14}
            color={COLORS.textSecondary}
            style={styles.metaIcon}
          />
          <Text style={styles.metaText} numberOfLines={1}>
            {scheduleMeta.combined}
          </Text>
        </View>

        <View style={styles.metaRow}>
          <Ionicons
            name="location-outline"
            size={14}
            color={COLORS.textSecondary}
            style={styles.metaIcon}
          />
          <Text style={styles.metaText} numberOfLines={1}>
            {addressLine || t("common.customer")}
          </Text>
          {!isCompleted && distanceKm != null ? (
            <Text style={styles.distanceText}>({distanceKm} km)</Text>
          ) : null}
        </View>
      </View>

      {/* Action Footer */}
      {isNewRequest ? (
        <View style={styles.requestActions}>
          <Button
            title={t("jobDetail.decline")}
            onPress={onDecline || (() => {})}
            variant="outline"
            size="sm"
            loading={loadingDecline}
            style={styles.actionBtn}
          />
          <Button
            title={t("jobDetail.acceptJob")}
            onPress={onAccept || (() => {})}
            variant="primary"
            size="sm"
            loading={loadingAccept}
            style={[styles.actionBtn, { flex: 1.4 }]}
          />
        </View>
      ) : (
        <View style={styles.activeActions}>
          {!isCompleted ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleNavigate}
              style={styles.navButton}
            >
              <Ionicons name="navigate-outline" size={16} color={COLORS.primary} />
              <Text style={styles.navButtonText}>{t("common.navigate")}</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="checkmark-circle" size={15} color={COLORS.successDark} />
              <Text style={{ fontSize: 12, fontWeight: "700", color: COLORS.successDark }}>
                {t("jobs.completedBadge")}
              </Text>
            </View>
          )}
          <View style={styles.viewDetailRow}>
            <Text style={styles.viewDetailText}>{t("common.view")}</Text>
            <Ionicons name="chevron-forward" size={14} color={COLORS.primary} />
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  newRequestCard: {
    borderColor: COLORS.primary,
    backgroundColor: "#FFFDFB",
    borderWidth: 1.5,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: SPACING.sm,
  },
  payoutBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primaryLight,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: RADIUS.md,
  },
  payoutLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: COLORS.primaryDark,
    marginRight: 4,
    fontWeight: "700",
  },
  payoutValue: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.primary,
  },
  serviceRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  serviceImage: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
  },
  servicePlaceholder: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  serviceDetails: {
    flex: 1,
    marginLeft: SPACING.md,
  },
  serviceTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 15,
    color: COLORS.text,
  },
  customerName: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: SPACING.sm,
  },
  metaContainer: {
    gap: 4,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaIcon: {
    marginRight: 6,
    width: 16,
  },
  metaText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flex: 1,
  },
  distanceText: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.primary,
    fontWeight: "700",
    marginLeft: 4,
  },
  requestActions: {
    flexDirection: "row",
    gap: SPACING.sm,
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  actionBtn: {
    flex: 1,
  },
  activeActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  navButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primaryLight,
  },
  navButtonText: {
    ...TYPOGRAPHY.small,
    color: COLORS.primary,
    fontWeight: "700",
    marginLeft: 4,
  },
  viewDetailRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  viewDetailText: {
    ...TYPOGRAPHY.small,
    color: COLORS.primary,
    fontWeight: "700",
    marginRight: 2,
  },
});
