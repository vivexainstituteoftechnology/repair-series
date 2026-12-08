import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { WebView as RNWebView } from "react-native-webview";
import { collection, getDocs } from "firebase/firestore";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { db } from "../../services/firebase";
import { openMapsNavigation } from "../../services/locationService";
import { navigateToRoute } from "../../navigation/navigationRef";

const WebView = RNWebView as unknown as React.ComponentType<any>;

interface HubZoneItem {
  id: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  categoryIds?: string[];
  polygon?: Array<{ lat: number; lng: number }>;
}

interface AuthorizedCategoryItem {
  id: string;
  name: string;
}

function buildLeafletHtml(hub: HubZoneItem): string {
  const lat = Number.isFinite(hub.latitude) ? hub.latitude : 28.4595;
  const lng = Number.isFinite(hub.longitude) ? hub.longitude : 77.0266;
  const radiusMeters = Math.max(500, Math.round((hub.radiusKm || 10) * 1000));
  const polygonJson = JSON.stringify(
    Array.isArray(hub.polygon) && hub.polygon.length >= 3
      ? hub.polygon.map((p) => [p.lat, p.lng])
      : null,
  );
  const safeName = JSON.stringify(hub.name);

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=yes" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #eef2f6; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
    .leaflet-control-attribution { font-size: 9px !important; opacity: 0.65; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function() {
      var center = [${lat}, ${lng}];
      var map = L.map('map', { zoomControl: true }).setView(center, 12);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        subdomains: 'abcd',
        attribution: '&copy; OSM &copy; CARTO'
      }).addTo(map);

      var polygonCoords = ${polygonJson};
      var coverageLayer;
      if (polygonCoords && polygonCoords.length >= 3) {
        coverageLayer = L.polygon(polygonCoords, {
          color: '#475569',
          weight: 2,
          fillColor: '#64748B',
          fillOpacity: 0.34
        }).addTo(map);
      } else {
        coverageLayer = L.circle(center, {
          radius: ${radiusMeters},
          color: '#C45508',
          weight: 2,
          fillColor: '#64748B',
          fillOpacity: 0.28
        }).addTo(map);
      }

      var outerPulse = L.circleMarker(center, {
        radius: 11,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#2563EB',
        fillOpacity: 0.98
      }).addTo(map);
      outerPulse.bindPopup('<b>' + ${safeName} + '</b><br/>Coverage: ${hub.radiusKm} km');

      try {
        map.fitBounds(coverageLayer.getBounds(), { padding: [24, 24], maxZoom: 14 });
      } catch (e) {}

      window.recenterHub = function() {
        try {
          map.fitBounds(coverageLayer.getBounds(), { padding: [24, 24], maxZoom: 14 });
        } catch (e) {
          map.setView(center, 12);
        }
      };
    })();
  </script>
</body>
</html>`;
}

export const MyHubScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { partnerDoc } = useAuth();
  const { t } = useLanguage();
  const webViewRef = useRef<any>(null);

  const [authorizedCategories, setAuthorizedCategories] = useState<AuthorizedCategoryItem[]>([]);
  const [loadingCats, setLoadingCats] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("__all__");
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const [selectedHubIdx, setSelectedHubIdx] = useState(0);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);

  // Dynamically extract authorized category IDs & fallback labels from partnerDoc
  const assignedCatTokens = useMemo(() => {
    const ids = new Set<string>();
    const addToken = (val: unknown) => {
      const s = String(val || "").trim();
      if (s) ids.add(s);
    };

    addToken(partnerDoc?.categoryId);
    addToken(partnerDoc?.professional?.categoryId);
    if (Array.isArray(partnerDoc?.categoryIds)) {
      partnerDoc.categoryIds.forEach(addToken);
    }
    if (Array.isArray(partnerDoc?.professional?.categoryIds)) {
      partnerDoc.professional.categoryIds.forEach(addToken);
    }
    if (
      partnerDoc?.assignedServiceCategories &&
      typeof partnerDoc.assignedServiceCategories === "object"
    ) {
      Object.keys(partnerDoc.assignedServiceCategories).forEach(addToken);
    }
    const rawServices = (partnerDoc as any)?.services;
    if (Array.isArray(rawServices)) {
      for (const block of rawServices) {
        if (!block || typeof block !== "object") continue;
        addToken(block.categoryId);
        if (Array.isArray(block.categories)) {
          block.categories.forEach((c: any) => addToken(c?.categoryId));
        }
      }
    }
    return Array.from(ids);
  }, [partnerDoc]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const snap = await getDocs(collection(db, "categories"));
        const catalogMap = new Map<string, string>();
        snap.forEach((docSnap) => {
          const d = docSnap.data() || {};
          const name = String(d.name || d.title || docSnap.id).trim();
          catalogMap.set(docSnap.id, name);
        });

        const resolved: AuthorizedCategoryItem[] = [];
        for (const token of assignedCatTokens) {
          const friendly = catalogMap.get(token);
          resolved.push({
            id: token,
            name:
              friendly ||
              token
                .replace(/[-_]+/g, " ")
                .replace(/\b\w/g, (m) => m.toUpperCase()),
          });
        }

        // Fallback to skills text if partner record only holds comma-separated skills
        if (resolved.length === 0 && partnerDoc?.skills) {
          const skillParts = Array.isArray(partnerDoc.skills)
            ? partnerDoc.skills
            : String(partnerDoc.skills).split(",");
          skillParts
            .map((s) => String(s).trim())
            .filter(Boolean)
            .forEach((name, idx) => resolved.push({ id: `skill_${idx}`, name }));
        }

        if (active) {
          setAuthorizedCategories(resolved);
          if (resolved.length > 0 && selectedCategoryId === "__all__") {
            setSelectedCategoryId(resolved[0].id);
          }
        }
      } catch {
        if (active) {
          setAuthorizedCategories(
            assignedCatTokens.map((id) => ({
              id,
              name: id.replace(/[-_]+/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()),
            })),
          );
        }
      } finally {
        if (active) setLoadingCats(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [assignedCatTokens, partnerDoc?.skills]);

  // Build dynamic hubs from backend partner profile
  const hubs: HubZoneItem[] = useMemo(() => {
    const baseRadius = Number(partnerDoc?.serviceRadius) || 10;
    const baseCity = String(partnerDoc?.city || partnerDoc?.address?.city || "Service City").trim();
    const baseLatRaw =
      partnerDoc?.latitude ?? partnerDoc?.address?.latitude ?? partnerDoc?.kyc?.address?.latitude;
    const baseLngRaw =
      partnerDoc?.longitude ?? partnerDoc?.address?.longitude ?? partnerDoc?.kyc?.address?.longitude;
    const baseLat = baseLatRaw != null && Number.isFinite(Number(baseLatRaw)) ? Number(baseLatRaw) : 28.4595;
    const baseLng = baseLngRaw != null && Number.isFinite(Number(baseLngRaw)) ? Number(baseLngRaw) : 77.0266;

    const rawHubs = [
      ...(Array.isArray(partnerDoc?.hubs) ? partnerDoc.hubs : []),
      ...(Array.isArray(partnerDoc?.assignedHubs) ? partnerDoc.assignedHubs : []),
    ];

    const out: HubZoneItem[] = [];
    rawHubs.forEach((h, i) => {
      if (!h || !h.name) return;
      out.push({
        id: String(h.id || `hub_${i}`),
        name: String(h.name).trim(),
        city: String(h.city || baseCity),
        latitude:
          h.latitude != null && Number.isFinite(Number(h.latitude)) ? Number(h.latitude) : baseLat,
        longitude:
          h.longitude != null && Number.isFinite(Number(h.longitude))
            ? Number(h.longitude)
            : baseLng,
        radiusKm: Number(h.radiusKm) || baseRadius,
        categoryIds: Array.isArray(h.categoryIds) ? h.categoryIds : undefined,
        polygon: Array.isArray(h.polygon) ? h.polygon : undefined,
      });
    });

    if (out.length === 0) {
      const areaLabel = String(
        partnerDoc?.areaAddress ||
          partnerDoc?.address?.street ||
          partnerDoc?.address?.fullAddress ||
          baseCity,
      )
        .split(",")[0]
        .trim();
      out.push({
        id: "primary_hub",
        name: areaLabel || `${baseCity} Hub`,
        city: baseCity,
        latitude: baseLat,
        longitude: baseLng,
        radiusKm: baseRadius,
      });
    }

    return out;
  }, [partnerDoc]);

  const filteredHubs = useMemo(() => {
    if (selectedCategoryId === "__all__") return hubs;
    const matched = hubs.filter(
      (h) => !h.categoryIds || h.categoryIds.length === 0 || h.categoryIds.includes(selectedCategoryId),
    );
    return matched.length > 0 ? matched : hubs;
  }, [hubs, selectedCategoryId]);

  const activeHub = filteredHubs[selectedHubIdx] || filteredHubs[0];
  const selectedCategoryName =
    selectedCategoryId === "__all__"
      ? t("hub.allCategories")
      : authorizedCategories.find((c) => c.id === selectedCategoryId)?.name ||
        authorizedCategories[0]?.name ||
        t("hub.allCategories");

  const mapHtml = useMemo(
    () => (activeHub ? buildLeafletHtml(activeHub) : ""),
    [activeHub],
  );

  const topInset = Math.max(
    insets.top,
    Platform.OS === "android" ? RNStatusBar.currentHeight || 0 : 0,
  );

  const faqs = [
    {
      q: t("hub.faqWhatIsHubQ"),
      a: t("hub.faqWhatIsHubA", {
        city: activeHub?.city || partnerDoc?.city || "your city",
        radius: activeHub?.radiusKm || Number(partnerDoc?.serviceRadius) || 10,
      }),
    },
    {
      q: t("hub.faqOutsideLeadsQ"),
      a: t("hub.faqOutsideLeadsA"),
    },
  ];

  return (
    <View style={styles.container}>
      {/* Custom Top Header matching Reference Screenshot + Category Dropdown Selector */}
      <View style={[styles.topHeader, { paddingTop: topInset + 10 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          activeOpacity={0.75}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {t("hub.title")}
        </Text>

        <TouchableOpacity
          onPress={() => setDropdownVisible(true)}
          activeOpacity={0.78}
          style={styles.categoryDropdownBtn}
        >
          <Text style={styles.categoryDropdownText} numberOfLines={1}>
            {selectedCategoryName}
          </Text>
          <Ionicons name="chevron-down" size={16} color={COLORS.text} />
        </TouchableOpacity>
      </View>

      {/* Hub Zone Underline Tabs */}
      <View style={styles.hubTabsBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.hubTabsScroll}
        >
          {filteredHubs.map((hub, idx) => {
            const active = idx === selectedHubIdx;
            return (
              <TouchableOpacity
                key={hub.id}
                onPress={() => setSelectedHubIdx(idx)}
                style={styles.hubTabItem}
                activeOpacity={0.75}
              >
                <Text style={[styles.hubTabText, active && styles.hubTabTextActive]}>
                  {hub.name}
                </Text>
                <View style={[styles.hubTabIndicator, active && styles.hubTabIndicatorActive]} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Interactive Coverage Map */}
        <View style={styles.mapContainer}>
          {activeHub ? (
            <WebView
              ref={webViewRef}
              key={`${activeHub.id}_${activeHub.latitude}_${activeHub.longitude}`}
              source={{ html: mapHtml }}
              style={styles.mapWebView}
              javaScriptEnabled
              domStorageEnabled
              startInLoadingState
              renderLoading={() => (
                <View style={styles.mapLoading}>
                  <ActivityIndicator size="large" color={COLORS.primary} />
                </View>
              )}
            />
          ) : null}

          <View style={styles.mapOverlayControls}>
            <TouchableOpacity
              onPress={() => webViewRef.current?.injectJavaScript("window.recenterHub && window.recenterHub(); true;")}
              style={styles.mapControlBtn}
              activeOpacity={0.85}
            >
              <Ionicons name="locate" size={15} color={COLORS.text} />
              <Text style={styles.mapControlText}>{t("hub.recenter")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                openMapsNavigation(
                  activeHub?.name || partnerDoc?.areaAddress || partnerDoc?.city,
                  activeHub?.latitude,
                  activeHub?.longitude,
                ).catch(() => {})
              }
              style={[styles.mapControlBtn, { backgroundColor: COLORS.primary }]}
              activeOpacity={0.85}
            >
              <Ionicons name="open-outline" size={14} color="#FFFFFF" />
              <Text style={[styles.mapControlText, { color: "#FFFFFF" }]}>
                {t("hub.openInMaps")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Hub Summary & Authorized Categories Card */}
        <View style={styles.infoCard}>
          <View style={styles.hubStatsRow}>
            <View style={styles.hubStatBadge}>
              <Ionicons name="radio-button-on" size={14} color="#2563EB" />
              <Text style={styles.hubStatTitle}>{activeHub?.name}</Text>
            </View>
            <View style={styles.radiusBadge}>
              <Ionicons name="navigate-circle-outline" size={14} color={COLORS.primaryDark} />
              <Text style={styles.radiusBadgeText}>
                {t("hub.coverageRadius", { radius: activeHub?.radiusKm || 10 })}
              </Text>
            </View>
          </View>

          <Text style={styles.subSectionLabel}>{t("hub.authorizedCategories")}</Text>
          {loadingCats ? (
            <ActivityIndicator size="small" color={COLORS.primary} style={{ alignSelf: "flex-start" }} />
          ) : (
            <View style={styles.categoryChipsWrap}>
              {authorizedCategories.map((cat) => {
                const isSel = cat.id === selectedCategoryId;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => setSelectedCategoryId(cat.id)}
                    style={[styles.catChip, isSel && styles.catChipActive]}
                    activeOpacity={0.78}
                  >
                    <Ionicons
                      name="checkmark-circle"
                      size={14}
                      color={isSel ? COLORS.primaryDark : COLORS.successDark}
                    />
                    <Text style={[styles.catChipText, isSel && styles.catChipTextActive]}>
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Help Chahiye? / FAQs */}
        <View style={styles.helpSection}>
          <Text style={styles.helpSectionTitle}>{t("hub.helpTitle")}</Text>

          {faqs.map((faq, idx) => {
            const expanded = expandedFaq === idx;
            return (
              <View key={idx} style={styles.faqRow}>
                <TouchableOpacity
                  onPress={() => setExpandedFaq(expanded ? null : idx)}
                  style={styles.faqHeader}
                  activeOpacity={0.75}
                >
                  <Text style={styles.faqQuestion}>{faq.q}</Text>
                  <Ionicons
                    name={expanded ? "chevron-down" : "chevron-forward"}
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </TouchableOpacity>
                {expanded ? <Text style={styles.faqAnswer}>{faq.a}</Text> : null}
              </View>
            );
          })}

          <TouchableOpacity
            onPress={() => navigateToRoute("PartnerSupport", undefined, navigation)}
            style={styles.supportLinkRow}
            activeOpacity={0.75}
          >
            <Ionicons name="headset-outline" size={18} color={COLORS.primary} />
            <Text style={styles.supportLinkText}>{t("hub.contactSupport")}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.primary} />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Authorized Categories Dropdown Modal matching Screenshot 4 */}
      <Modal
        visible={dropdownVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDropdownVisible(false)}
      >
        <Pressable
          style={[styles.dropdownOverlay, { paddingTop: topInset + 56 }]}
          onPress={() => setDropdownVisible(false)}
        >
          <View style={styles.dropdownMenu}>
            {authorizedCategories.length > 1 ? (
              <TouchableOpacity
                onPress={() => {
                  setSelectedCategoryId("__all__");
                  setDropdownVisible(false);
                }}
                style={styles.dropdownItem}
              >
                <Text
                  style={[
                    styles.dropdownItemText,
                    selectedCategoryId === "__all__" && styles.dropdownItemTextActive,
                  ]}
                >
                  {t("hub.allCategories")}
                </Text>
                {selectedCategoryId === "__all__" ? (
                  <Ionicons name="checkmark" size={18} color={COLORS.text} />
                ) : null}
              </TouchableOpacity>
            ) : null}

            {authorizedCategories.map((cat) => {
              const selected = cat.id === selectedCategoryId;
              return (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() => {
                    setSelectedCategoryId(cat.id);
                    setDropdownVisible(false);
                  }}
                  style={styles.dropdownItem}
                >
                  <Text
                    style={[
                      styles.dropdownItemText,
                      selected && styles.dropdownItemTextActive,
                    ]}
                  >
                    {cat.name}
                  </Text>
                  {selected ? <Ionicons name="checkmark" size={18} color={COLORS.text} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    paddingHorizontal: SPACING.md,
    paddingBottom: 10,
    gap: 10,
  },
  backBtn: { padding: 4 },
  headerTitle: { ...TYPOGRAPHY.h2, fontSize: 19, color: COLORS.text, flex: 1 },
  categoryDropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "48%",
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  categoryDropdownText: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.text,
  },
  hubTabsBar: {
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  hubTabsScroll: {
    paddingHorizontal: SPACING.md,
    gap: SPACING.lg,
  },
  hubTabItem: {
    paddingTop: 8,
    alignItems: "center",
  },
  hubTabText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.textSecondary,
    paddingBottom: 10,
  },
  hubTabTextActive: {
    color: COLORS.text,
    fontWeight: "800",
  },
  hubTabIndicator: {
    height: 2.5,
    width: "100%",
    backgroundColor: "transparent",
  },
  hubTabIndicatorActive: {
    backgroundColor: COLORS.text,
  },
  scrollContent: {
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  mapContainer: {
    height: 290,
    width: "100%",
    backgroundColor: "#E2E8F0",
    position: "relative",
  },
  mapWebView: {
    flex: 1,
    backgroundColor: "transparent",
  },
  mapLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF2F6",
  },
  mapOverlayControls: {
    position: "absolute",
    right: SPACING.md,
    bottom: SPACING.md,
    flexDirection: "row",
    gap: 8,
  },
  mapControlBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.card,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    elevation: 4,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  mapControlText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: COLORS.text,
  },
  infoCard: {
    marginHorizontal: SPACING.md,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: SPACING.sm,
  },
  hubStatsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  hubStatBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  hubStatTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 15,
    color: COLORS.text,
  },
  radiusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  radiusBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primaryDark,
  },
  subSectionLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: "800",
    color: COLORS.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 4,
  },
  categoryChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  catChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  catChipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: COLORS.text,
  },
  catChipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: "700",
  },
  helpSection: {
    marginHorizontal: SPACING.md,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  helpSectionTitle: {
    ...TYPOGRAPHY.h2,
    fontSize: 19,
    color: COLORS.text,
    marginBottom: SPACING.sm,
  },
  faqRow: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingVertical: 12,
  },
  faqHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  faqQuestion: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.text,
    fontWeight: "600",
    flex: 1,
  },
  faqAnswer: {
    ...TYPOGRAPHY.caption,
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 6,
    lineHeight: 19,
  },
  supportLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: SPACING.md,
  },
  supportLinkText: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13.5,
    color: COLORS.primary,
    flex: 1,
  },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.22)",
    alignItems: "flex-end",
    paddingRight: SPACING.md,
  },
  dropdownMenu: {
    minWidth: 210,
    maxWidth: "75%",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 4,
    elevation: 10,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    gap: 12,
  },
  dropdownItemText: {
    ...TYPOGRAPHY.body,
    fontSize: 14,
    color: COLORS.text,
  },
  dropdownItemTextActive: {
    fontWeight: "800",
  },
});
