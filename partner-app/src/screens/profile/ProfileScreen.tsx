import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { collection, getDocs } from "firebase/firestore";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { db } from "../../services/firebase";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { TopBarActions } from "../../components/common/TopBarActions";
import { Badge } from "../../components/common/Badge";
import { AppImage } from "../../components/common/AppImage";
import { APP_INFO } from "../../config/env";
import { navigateToRoute } from "../../navigation/navigationRef";

export const ProfileScreen = ({ navigation }: any) => {
  const { partnerDoc, verificationStatus, logout } = useAuth();
  const { t, languageMeta } = useLanguage();
  const [categoryNames, setCategoryNames] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const rawIds = [
      partnerDoc?.categoryId,
      ...(Array.isArray(partnerDoc?.categoryIds) ? partnerDoc.categoryIds : []),
      ...(Array.isArray(partnerDoc?.professional?.categoryIds)
        ? partnerDoc.professional.categoryIds
        : []),
    ]
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    const uniqueIds = Array.from(new Set(rawIds));

    if (uniqueIds.length === 0) {
      setCategoryNames([]);
      return;
    }

    getDocs(collection(db, "categories"))
      .then((snap) => {
        if (!active) return;
        const map = new Map<string, string>();
        snap.forEach((d) => {
          const data = d.data() || {};
          map.set(d.id, String(data.name || data.title || d.id).trim());
        });
        setCategoryNames(uniqueIds.map((id) => map.get(id) || id));
      })
      .catch(() => {
        if (active) setCategoryNames(uniqueIds);
      });
    return () => {
      active = false;
    };
  }, [partnerDoc?.categoryId, partnerDoc?.categoryIds, partnerDoc?.professional?.categoryIds]);

  const assignedCategoriesLabel = useMemo(() => {
    if (categoryNames.length > 0) return categoryNames.join(", ");
    if (Array.isArray(partnerDoc?.skills)) return partnerDoc.skills.join(", ");
    return String(partnerDoc?.skills || partnerDoc?.categoryId || "Home & Appliance Repair");
  }, [categoryNames, partnerDoc?.skills, partnerDoc?.categoryId]);

  const hubSummaryName = useMemo(() => {
    const firstHub = partnerDoc?.hubs?.[0]?.name || partnerDoc?.assignedHubs?.[0]?.name;
    if (firstHub) return firstHub;
    return (
      String(partnerDoc?.areaAddress || partnerDoc?.city || "Base Hub")
        .split(",")[0]
        .trim() || "Base Hub"
    );
  }, [partnerDoc?.hubs, partnerDoc?.assignedHubs, partnerDoc?.areaAddress, partnerDoc?.city]);

  const handleLogout = () => {
    Alert.alert(
      t("profile.signOutTitle"),
      t("profile.signOutBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("profile.signOut"),
          style: "destructive",
          onPress: async () => {
            await logout();
          },
        },
      ],
    );
  };

  const handleCodeOfConduct = () => {
    Alert.alert(
      t("profile.codeOfConduct"),
      "1. Carry valid ID and wear clean attire at every visit.\n" +
        "2. Verify the 4-digit customer OTP before opening any appliance.\n" +
        "3. Quote transparent rates and request customer approval for any extras in the app.\n" +
        "4. Record genuine before/after service photos and collect payment strictly through the approved booking bill.",
      [{ text: t("common.ok") }],
    );
  };

  const normalizedStatus = String(verificationStatus || "pending").toLowerCase();
  const statusTone =
    normalizedStatus === "approved" || normalizedStatus === "active"
      ? "success"
      : normalizedStatus === "pending" ||
          normalizedStatus === "under_review" ||
          normalizedStatus === "incomplete"
        ? "warning"
        : "danger";
  const hasRatings = Number(partnerDoc?.ratingCount || 0) > 0 && Number(partnerDoc?.rating || 0) > 0;
  const hubRadiusKm = Number(partnerDoc?.serviceRadius) || 10;

  return (
    <View style={styles.container}>
      <Header
        title={t("profile.title")}
        subtitle={t("profile.subtitle")}
        rightAction={<TopBarActions showCalendar showAlerts />}
      />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Profile Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatarCircle}>
            <AppImage
              uri={
                partnerDoc?.profileImage ||
                partnerDoc?.avatar ||
                (partnerDoc as any)?.profilePhotoUrl ||
                (partnerDoc as any)?.photoUrl ||
                (partnerDoc as any)?.photoURL ||
                (partnerDoc as any)?.avatarUrl ||
                (partnerDoc as any)?.kyc?.personal?.profileImageUrl ||
                null
              }
              targetWidth={200}
              style={styles.avatarImg}
              fallbackIconName="person"
              fallbackIconSize={32}
              fallbackIconColor={COLORS.primary}
              componentName="ProfileScreen"
            />
          </View>

          <Text style={styles.partnerName}>{partnerDoc?.name || t("home.partner")}</Text>
          <Text style={styles.partnerPhone}>+91 {partnerDoc?.phone || "Registered"}</Text>

          <View style={styles.badgeRow}>
            <Badge
              label={String(verificationStatus).replace(/_/g, " ").toUpperCase()}
              tone={statusTone}
              dot
            />
            <View style={styles.ratingBadge}>
              <Ionicons name="star" size={12} color="#F59E0B" />
              <Text style={styles.ratingText}>
                {hasRatings
                  ? `${Number(partnerDoc?.rating).toFixed(1)} (${partnerDoc?.ratingCount})`
                  : "New"}
              </Text>
            </View>
          </View>
        </View>

        {/* Trade & My Hub Card */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("profile.tradeCard")}</Text>

          <View style={styles.infoRow}>
            <Ionicons name="construct-outline" size={18} color={COLORS.primary} />
            <View style={styles.infoTextWrapper}>
              <Text style={styles.infoKey}>{t("profile.primaryCategory")}</Text>
              <Text style={styles.infoVal}>{assignedCategoriesLabel}</Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <Ionicons name="location-outline" size={18} color={COLORS.primary} />
            <View style={styles.infoTextWrapper}>
              <Text style={styles.infoKey}>{t("profile.operatingZone")}</Text>
              <Text style={styles.infoVal}>
                {partnerDoc?.city || "Gurugram"} ({partnerDoc?.areaAddress || "Base Area"})
              </Text>
            </View>
          </View>

          {/* Renamed Service Radius -> My Hub (interactive button opening Map Screen) */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => navigateToRoute("MyHub", undefined, navigation)}
            style={styles.hubNavRow}
          >
            <View style={styles.hubNavIcon}>
              <Ionicons name="map-outline" size={18} color={COLORS.primaryDark} />
            </View>
            <View style={styles.infoTextWrapper}>
              <Text style={styles.infoKey}>{t("profile.myHubRow")}</Text>
              <Text style={styles.infoVal}>
                {t("profile.myHubDesc", { hub: hubSummaryName, radius: hubRadiusKm })}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.primaryDark} />
          </TouchableOpacity>
        </View>

        {/* Menu Navigation */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("profile.menuSection")}</Text>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToRoute("MyHub", undefined, navigation)}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.primaryLight }]}>
              <Ionicons name="compass-outline" size={18} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuText}>{t("profile.myHubRow")}</Text>
              <Text style={styles.menuSubText}>
                {t("profile.myHubDesc", { hub: hubSummaryName, radius: hubRadiusKm })}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToRoute("Calendar", undefined, navigation)}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.primaryLight }]}>
              <Ionicons name="calendar-outline" size={18} color={COLORS.primary} />
            </View>
            <Text style={styles.menuText}>{t("profile.myCalendar")}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToRoute("Target", undefined, navigation)}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.warningLight }]}>
              <Ionicons name="disc-outline" size={18} color={COLORS.warningDark} />
            </View>
            <Text style={styles.menuText}>{t("profile.targetsMetrics")}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToRoute("AppSettings", undefined, navigation)}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: "#EEF2FF" }]}>
              <Ionicons name="settings-outline" size={18} color="#4F46E5" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuText}>{t("profile.appSettings")}</Text>
              <Text style={styles.menuSubText}>
                {t("profile.appSettingsDesc", { language: languageMeta.nativeName })}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToRoute("PartnerSupport", undefined, navigation)}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.primaryLight }]}>
              <Ionicons name="headset-outline" size={18} color={COLORS.primary} />
            </View>
            <Text style={styles.menuText}>{t("profile.helpSupport")}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigateToRoute("Earnings", undefined, navigation)}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.successLight }]}>
              <Ionicons name="wallet-outline" size={18} color={COLORS.success} />
            </View>
            <Text style={styles.menuText}>{t("profile.walletPayouts")}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.navigate("Legal", { type: "terms" })}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.backgroundSecondary }]}>
              <Ionicons name="document-text-outline" size={18} color={COLORS.textSecondary} />
            </View>
            <Text style={styles.menuText}>Partner Terms &amp; Conditions</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.navigate("Legal", { type: "privacy" })}
            style={styles.menuItem}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.backgroundSecondary }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.textSecondary} />
            </View>
            <Text style={styles.menuText}>Partner Privacy Policy</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleCodeOfConduct}
            style={[styles.menuItem, { borderBottomWidth: 0 }]}
          >
            <View style={[styles.menuIconCircle, { backgroundColor: COLORS.backgroundSecondary }]}>
              <Ionicons name="ribbon-outline" size={18} color={COLORS.textSecondary} />
            </View>
            <Text style={styles.menuText}>{t("profile.codeOfConduct")}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleLogout}
          style={styles.logoutButton}
        >
          <Ionicons name="log-out-outline" size={20} color={COLORS.danger} />
          <Text style={styles.logoutText}>{t("profile.signOut")}</Text>
        </TouchableOpacity>

        {/* App Version Info */}
        <View style={styles.appInfo}>
          <Text style={styles.appInfoText}>
            Repair Series Partner · v{APP_INFO.version}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  profileCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 2,
    borderColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.sm,
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  partnerName: { ...TYPOGRAPHY.h2, color: COLORS.text },
  partnerPhone: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 2 },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  ratingBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF3C7",
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: RADIUS.full,
    gap: 3,
  },
  ratingText: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: "#B45309",
    fontWeight: "700",
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 14,
    color: COLORS.text,
    marginBottom: SPACING.md,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: SPACING.md,
  },
  infoTextWrapper: { flex: 1, marginLeft: SPACING.md },
  infoKey: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, fontSize: 11 },
  infoVal: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.text,
    fontSize: 13,
    marginTop: 2,
  },
  hubNavRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: "#F5C29B",
  },
  hubNavIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  menuIconCircle: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    marginRight: SPACING.md,
  },
  menuText: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.text,
    flex: 1,
    fontWeight: "600",
  },
  menuSubText: {
    ...TYPOGRAPHY.small,
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.dangerLight,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: "#FECDD3",
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  logoutText: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.danger,
    fontSize: 14,
  },
  appInfo: { marginTop: SPACING.xl, alignItems: "center" },
  appInfoText: { ...TYPOGRAPHY.small, fontSize: 11, color: COLORS.textMuted },
});
