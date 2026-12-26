import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "../../services/firebase";
import { PartnerApi } from "../../services/apiClient";
import { useLanguage } from "../../context/LanguageContext";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { BookingDoc } from "../../types/booking";

export interface CatalogVariation {
  id: string;
  title: string;
  price: number;
  originalPrice?: number | null;
  tagline?: string | null;
  description?: string | null;
  imageUrl?: string | null;
}

export interface CatalogProcessStep {
  title?: string;
  description?: string;
  imageUrl?: string | null;
}

interface CatalogService {
  id: string;
  name: string;
  description: string;
  price: number;
  startingPrice: number;
  hasVariations: boolean;
  variations: CatalogVariation[];
  imageUrl?: string;
  categoryId?: string;
  duration?: string;
  rating?: number;
  reviewCount?: number;
  processSteps: CatalogProcessStep[];
}

interface CatalogSparePart {
  id: string;
  title: string;
  price: number;
  imageUrl?: string;
  categoryId?: string;
}

interface SelectedReplacementChoice {
  serviceId: string;
  serviceName: string;
  variationId?: string;
  variationName?: string;
  price: number;
  imageUrl?: string;
}

interface ServiceAndSparePartsModalProps {
  visible: boolean;
  booking: BookingDoc;
  onClose: () => void;
  onSuccess?: () => void;
}

function slugifyVar(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeVariations(
  rawList: unknown,
  standaloneList: CatalogVariation[] = [],
): CatalogVariation[] {
  const byId = new Map<string, CatalogVariation>();

  if (Array.isArray(rawList)) {
    rawList.forEach((raw, idx) => {
      if (!raw || typeof raw !== "object") return;
      const r = raw as Record<string, any>;
      const status = String(r.status ?? "Active").trim().toLowerCase();
      if (status === "inactive" || status === "disabled" || status === "deleted") return;
      const title = String(r.title ?? r.name ?? "").trim();
      const rawId = String(r.id ?? r.variationId ?? "").trim();
      const id = rawId || (title ? slugifyVar(title) : `var-${idx}`);
      const price = Number(r.price ?? r.amount ?? 0);
      if (!id || !title || !Number.isFinite(price) || price < 0) return;

      const mrp = Number(
        r.originalPrice ?? r.mrp ?? r.oldPrice ?? r.compareAtPrice ?? 0,
      );
      byId.set(id, {
        id,
        title,
        price,
        originalPrice: Number.isFinite(mrp) && mrp > price ? mrp : null,
        tagline:
          String(
            r.tagline ?? r.subtitle ?? r.shortDescription ?? r.shortDesc ?? "",
          ).trim() || null,
        description: String(r.description ?? r.desc ?? "").trim() || null,
        imageUrl: String(r.imageUrl ?? r.image ?? "").trim() || null,
      });
    });
  }

  for (const sv of standaloneList) {
    if (!byId.has(sv.id)) byId.set(sv.id, sv);
  }

  return Array.from(byId.values());
}

export const ServiceAndSparePartsModal: React.FC<ServiceAndSparePartsModalProps> = ({
  visible,
  booking,
  onClose,
  onSuccess,
}) => {
  const { t } = useLanguage();
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState<"spare" | "main">("spare");
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState("");

  const [mainServices, setMainServices] = useState<CatalogService[]>([]);
  const [spareCatalog, setSpareCatalog] = useState<CatalogSparePart[]>([]);
  const [lockedCategoryId, setLockedCategoryId] = useState<string>("");
  const detailScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const [selectedReplacement, setSelectedReplacement] =
    useState<SelectedReplacementChoice | null>(null);
  const [detailService, setDetailService] = useState<CatalogService | null>(null);
  const [spareQtyMap, setSpareQtyMap] = useState<Record<string, number>>({});

  // Reset variation detail modal scroll position to top whenever opened/reopened
  useEffect(() => {
    if (!detailService) return;
    const reset = () => detailScrollRef.current?.scrollTo({ y: 0, animated: false });
    reset();
    const raf = requestAnimationFrame(reset);
    const timer = setTimeout(reset, 80);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [detailService?.id]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoadingCatalog(true);
    setSelectedReplacement(null);
    setDetailService(null);
    setSpareQtyMap({});
    setNotes("");
    setSearch("");

    (async () => {
      try {
        // Determine trusted booking category ID (fallback to original service doc if omitted on booking)
        let targetCategoryId = String(
          booking.categoryId || (booking as any).category_id || "",
        ).trim();
        if (!targetCategoryId && booking.serviceId) {
          const origSvcSnap = await getDoc(doc(db, "services", String(booking.serviceId))).catch(() => null);
          if (origSvcSnap?.exists()) {
            const orig = origSvcSnap.data() as Record<string, any>;
            targetCategoryId = String(orig.categoryId || orig.category_id || "").trim();
          }
        }
        if (!cancelled) setLockedCategoryId(targetCategoryId);

        const matchesCategory = (data: Record<string, any>): boolean => {
          if (!targetCategoryId) return false;
          const single = String(data.categoryId || data.category_id || "").trim();
          if (single === targetCategoryId) return true;
          for (const field of ["categoryIds", "categories", "linkedCategoryIds"]) {
            if (Array.isArray(data[field]) && data[field].map((x: any) => String(x || "").trim()).includes(targetCategoryId)) {
              return true;
            }
          }
          return false;
        };

        const [svcSnap, spareSnap, varSnap] = await Promise.all([
          getDocs(collection(db, "services")),
          getDocs(collection(db, "additionalServices")),
          getDocs(collection(db, "variations")).catch(() => null),
        ]);

        const varsByServiceId = new Map<string, CatalogVariation[]>();
        if (varSnap) {
          varSnap.forEach((vd) => {
            const vData = vd.data() as Record<string, any>;
            const st = String(vData.status ?? "Active").trim().toLowerCase();
            if (st === "inactive" || st === "disabled" || st === "deleted") return;
            const sId = String(vData.serviceId || "").trim();
            if (!sId) return;
            const title = String(vData.title ?? vData.name ?? "").trim();
            const price = Number(vData.price ?? vData.amount ?? 0);
            if (!title || !Number.isFinite(price)) return;
            const list = varsByServiceId.get(sId) || [];
            const mrp = Number(vData.originalPrice ?? vData.mrp ?? 0);
            list.push({
              id: vd.id,
              title,
              price,
              originalPrice: Number.isFinite(mrp) && mrp > price ? mrp : null,
              tagline: String(vData.tagline ?? vData.subtitle ?? "").trim() || null,
              description: String(vData.description ?? "").trim() || null,
              imageUrl: String(vData.imageUrl ?? vData.image ?? "").trim() || null,
            });
            varsByServiceId.set(sId, list);
          });
        }

        const svcRows: CatalogService[] = [];
        svcSnap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          if (data.isActive === false || data.active === false) return;
          const status = String(data.status ?? "Active").trim().toLowerCase();
          if (status === "inactive" || status === "disabled" || status === "deleted") return;
          if (!matchesCategory(data)) return;

          const variations = normalizeVariations(
            data.variations,
            varsByServiceId.get(d.id) || [],
          );
          const hasVariations = Boolean(data.hasVariations) || variations.length > 0;
          const fixedPrice = Number(data.price ?? data.basePrice ?? data.amount ?? 0);
          const varPositivePrices = variations
            .map((v) => v.price)
            .filter((p) => Number.isFinite(p) && p > 0);
          const startingPrice =
            hasVariations && varPositivePrices.length > 0
              ? Math.min(...varPositivePrices)
              : fixedPrice;

          const rawSteps = Array.isArray(data.processSteps) ? data.processSteps : [];
          const processSteps: CatalogProcessStep[] = rawSteps
            .filter((st: any) => st && (st.title || st.description))
            .map((st: any) => ({
              title: String(st.title || "").trim(),
              description: String(st.description || "").trim(),
              imageUrl: String(st.imageUrl || st.image || "").trim() || null,
            }));

          svcRows.push({
            id: d.id,
            name: String(data.name || data.title || "Service").trim(),
            description: String(data.description || data.shortDescription || "").trim(),
            price: fixedPrice,
            startingPrice,
            hasVariations,
            variations,
            imageUrl: String(data.imageUrl || data.image || data.homeImage || "").trim(),
            categoryId: String(data.categoryId || data.category_id || "").trim(),
            duration: data.duration ? String(data.duration).trim() : undefined,
            rating: Number(data.rating || data.avgRating || 4.8) || 4.8,
            reviewCount: Number(data.reviewCount || data.totalReviews || 0) || 0,
            processSteps,
          });
        });

        const spareRows: CatalogSparePart[] = [];
        spareSnap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          if (data.isActive === false || data.active === false) return;
          const st = String(data.status ?? "Active").trim().toLowerCase();
          if (st === "inactive" || st === "disabled" || st === "deleted") return;
          if (!matchesCategory(data)) return;
          spareRows.push({
            id: d.id,
            title: String(data.title || data.serviceName || data.name || "Spare Part").trim(),
            price: Number(data.price ?? data.basePrice ?? 0),
            imageUrl: String(data.imageUrl || data.image || ""),
            categoryId: String(data.categoryId || data.category_id || ""),
          });
        });

        if (!cancelled) {
          setMainServices(svcRows.sort((a, b) => a.name.localeCompare(b.name)));
          setSpareCatalog(spareRows.sort((a, b) => a.title.localeCompare(b.title)));
        }
      } catch (err: any) {
        if (!cancelled) {
          Alert.alert(t("common.error"), err?.message || "Could not load catalog.");
        }
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, booking.categoryId, booking.serviceId, t]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mainServices;
    return mainServices.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.variations.some((v) => v.title.toLowerCase().includes(q)),
    );
  }, [mainServices, search]);

  const filteredSpares = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return spareCatalog;
    return spareCatalog.filter((sp) => sp.title.toLowerCase().includes(q));
  }, [spareCatalog, search]);

  const selectedSpareEntries = useMemo(() => {
    return Object.entries(spareQtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([id, quantity]) => {
        const meta = spareCatalog.find((x) => x.id === id);
        return {
          id,
          quantity,
          title: meta?.title || id,
          unitPrice: meta?.price || 0,
        };
      });
  }, [spareQtyMap, spareCatalog]);

  const spareSubtotal = selectedSpareEntries.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const hasAnyChange = Boolean(selectedReplacement) || selectedSpareEntries.length > 0;

  const updateSpareQty = (id: string, delta: number) => {
    setSpareQtyMap((prev) => {
      const next = Math.max(0, Math.min(10, (prev[id] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[id];
      else copy[id] = next;
      return copy;
    });
  };

  const handleToggleDirectService = (svc: CatalogService) => {
    if (svc.hasVariations && svc.variations.length > 0) {
      setDetailService(svc);
      return;
    }
    setSelectedReplacement((curr) =>
      curr && curr.serviceId === svc.id && !curr.variationId
        ? null
        : {
            serviceId: svc.id,
            serviceName: svc.name,
            price: svc.price,
            imageUrl: svc.imageUrl,
          },
    );
  };

  const handleSelectVariation = (svc: CatalogService, variation: CatalogVariation) => {
    setSelectedReplacement({
      serviceId: svc.id,
      serviceName: svc.name,
      variationId: variation.id,
      variationName: variation.title,
      price: variation.price,
      imageUrl: variation.imageUrl || svc.imageUrl,
    });
    setDetailService(null);
  };

  const handleSkip = async () => {
    setSubmitting(true);
    try {
      await PartnerApi.proposeJobChanges({
        bookingId: booking.id,
        skip: true,
      });
      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert(t("common.error"), err?.message || "Could not continue work stage.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendApproval = async () => {
    if (!hasAnyChange) {
      Alert.alert(t("common.error"), t("catalog.noChanges"));
      return;
    }
    setSubmitting(true);
    try {
      await PartnerApi.proposeJobChanges({
        bookingId: booking.id,
        replacementService: selectedReplacement
          ? {
              serviceId: selectedReplacement.serviceId,
              ...(selectedReplacement.variationId
                ? {
                    variationId: selectedReplacement.variationId,
                    variationName: selectedReplacement.variationName,
                  }
                : {}),
              title: selectedReplacement.variationName
                ? `${selectedReplacement.serviceName} - ${selectedReplacement.variationName}`
                : selectedReplacement.serviceName,
            }
          : null,
        proposedSpareParts: selectedSpareEntries.map((x) => ({
          id: x.id,
          quantity: x.quantity,
        })),
        notes: notes.trim() || undefined,
      });
      Alert.alert(t("catalog.sentTitle"), t("catalog.sentBody"));
      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert(t("common.error"), err?.message || "Could not send customer approval request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{t("catalog.title")}</Text>
            <Text style={styles.headerSubtitle}>
              {booking.categoryName
                ? `Category locked: ${booking.categoryName}`
                : lockedCategoryId
                  ? "Filtered to booking category only"
                  : t("catalog.subtitle")}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeIcon}>
            <Ionicons name="close" size={22} color={COLORS.text} />
          </TouchableOpacity>
        </View>

        {/* Section Tabs */}
        <View style={styles.sectionTabs}>
          <TouchableOpacity
            onPress={() => setActiveSection("spare")}
            style={[styles.sectionTab, activeSection === "spare" && styles.sectionTabActive]}
          >
            <Text
              style={[
                styles.sectionTabText,
                activeSection === "spare" && styles.sectionTabTextActive,
              ]}
            >
              {t("catalog.spareTab", { count: selectedSpareEntries.length })}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setActiveSection("main")}
            style={[styles.sectionTab, activeSection === "main" && styles.sectionTabActive]}
          >
            <Text
              style={[
                styles.sectionTabText,
                activeSection === "main" && styles.sectionTabTextActive,
              ]}
            >
              {t("catalog.mainTab")} {selectedReplacement ? "(1)" : ""}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={COLORS.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={
              activeSection === "spare" ? t("catalog.searchSpare") : t("catalog.searchMain")
            }
            placeholderTextColor={COLORS.textTertiary}
            style={styles.searchInput}
          />
        </View>

        {loadingCatalog ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            {activeSection === "main" ? (
              <>
                <View style={styles.currentBox}>
                  <Text style={styles.currentLabel}>{t("catalog.currentMainService")}</Text>
                  <Text style={styles.currentName}>
                    {booking.serviceName}
                    {booking.variationName ? ` - ${booking.variationName}` : ""}
                  </Text>
                  <Text style={styles.currentPrice}>
                    ₹{Number(booking.servicePrice ?? booking.amount ?? 0)}
                  </Text>
                </View>

                {selectedReplacement ? (
                  <View style={styles.chosenBanner}>
                    <Ionicons name="checkmark-circle" size={18} color={COLORS.successDark} />
                    <Text style={styles.chosenBannerText} numberOfLines={2}>
                      {t("catalog.optionSelected", {
                        name: selectedReplacement.variationName
                          ? `${selectedReplacement.serviceName} (${selectedReplacement.variationName})`
                          : selectedReplacement.serviceName,
                        price: selectedReplacement.price,
                      })}
                    </Text>
                    <TouchableOpacity onPress={() => setSelectedReplacement(null)}>
                      <Ionicons name="close-circle" size={18} color={COLORS.textSecondary} />
                    </TouchableOpacity>
                  </View>
                ) : null}

                {filteredServices.length === 0 ? (
                  <Text style={styles.emptyText}>
                    No eligible replacement services are available for this booking category.
                  </Text>
                ) : filteredServices.map((svc) => {
                  const hasVars = svc.hasVariations && svc.variations.length > 0;
                  const isCurrentExact =
                    svc.id === booking.serviceId &&
                    !hasVars &&
                    !booking.variationId;
                  const isServiceSelected = selectedReplacement?.serviceId === svc.id;

                  return (
                    <View
                      key={svc.id}
                      style={[
                        styles.serviceCard,
                        isServiceSelected && styles.cardSelected,
                        isCurrentExact && { opacity: 0.7 },
                      ]}
                    >
                      {svc.imageUrl ? (
                        <Image source={{ uri: svc.imageUrl }} style={styles.cardImage} />
                      ) : (
                        <View style={styles.cardImagePlaceholder}>
                          <Ionicons name="construct-outline" size={22} color={COLORS.primary} />
                        </View>
                      )}

                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle} numberOfLines={2}>
                          {svc.name}
                        </Text>
                        {svc.description ? (
                          <Text style={styles.cardDesc} numberOfLines={2}>
                            {svc.description}
                          </Text>
                        ) : null}

                        {hasVars ? (
                          <View style={styles.varPriceRow}>
                            <Text style={styles.cardPrice}>
                              {t("catalog.startingFrom", { price: svc.startingPrice })}
                            </Text>
                            <Text style={styles.varCountLabel}>
                              · {t("catalog.optionsAvailable", { count: svc.variations.length })}
                            </Text>
                          </View>
                        ) : (
                          <Text style={styles.cardPrice}>₹{svc.price}</Text>
                        )}
                      </View>

                      {isCurrentExact ? (
                        <View style={styles.selectedPill}>
                          <Text style={styles.selectedPillText}>{t("common.active")}</Text>
                        </View>
                      ) : hasVars ? (
                        <TouchableOpacity
                          onPress={() => setDetailService(svc)}
                          activeOpacity={0.78}
                          style={styles.viewBtn}
                        >
                          <Text style={styles.viewBtnText}>{t("common.view")}</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() => handleToggleDirectService(svc)}
                          activeOpacity={0.78}
                          style={[
                            styles.addBtn,
                            isServiceSelected && styles.addBtnSelected,
                          ]}
                        >
                          <Text
                            style={[
                              styles.addBtnText,
                              isServiceSelected && styles.addBtnTextSelected,
                            ]}
                          >
                            {isServiceSelected ? t("common.selected") : t("common.add")}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
              </>
            ) : filteredSpares.length === 0 ? (
              <Text style={styles.emptyText}>
                {search.trim()
                  ? "No spare parts matched your search in this category."
                  : "No eligible spare parts are available for this booking category."}
              </Text>
            ) : (
              filteredSpares.map((part) => {
                const qty = spareQtyMap[part.id] || 0;
                return (
                  <View
                    key={part.id}
                    style={[styles.serviceCard, qty > 0 && styles.cardSelected]}
                  >
                    {part.imageUrl ? (
                      <Image source={{ uri: part.imageUrl }} style={styles.cardImage} />
                    ) : (
                      <View style={styles.cardImagePlaceholder}>
                        <Ionicons name="hardware-chip-outline" size={22} color={COLORS.primary} />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {part.title}
                      </Text>
                      <Text style={styles.cardPrice}>₹{part.price}</Text>
                    </View>
                    <View style={styles.qtyBox}>
                      <TouchableOpacity
                        onPress={() => updateSpareQty(part.id, -1)}
                        style={styles.qtyBtn}
                      >
                        <Ionicons name="remove" size={16} color={COLORS.text} />
                      </TouchableOpacity>
                      <Text style={styles.qtyNum}>{qty}</Text>
                      <TouchableOpacity
                        onPress={() => updateSpareQty(part.id, 1)}
                        style={[styles.qtyBtn, styles.qtyBtnAdd]}
                      >
                        <Ionicons name="add" size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}

            {hasAnyChange ? (
              <View style={{ marginTop: SPACING.md }}>
                <Text style={styles.noteLabel}>{t("catalog.partnerNote")}</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder={t("catalog.notePlaceholder")}
                  placeholderTextColor={COLORS.textTertiary}
                  style={styles.noteInput}
                />
              </View>
            ) : null}
          </ScrollView>
        )}

        <View style={styles.footer}>
          {hasAnyChange ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>
                {selectedReplacement
                  ? `${selectedReplacement.variationName || selectedReplacement.serviceName}: ₹${selectedReplacement.price}  `
                  : ""}
                {spareSubtotal > 0 ? `Spare Parts: ₹${spareSubtotal}` : ""}
              </Text>
            </View>
          ) : null}
          <View style={styles.footerActions}>
            <Button
              title={t("common.skip")}
              variant="outline"
              size="md"
              disabled={submitting}
              onPress={handleSkip}
              style={{ flex: 1 }}
            />
            <Button
              title={t("catalog.sendApproval")}
              variant="primary"
              size="md"
              loading={submitting}
              disabled={!hasAnyChange || submitting}
              onPress={handleSendApproval}
              style={{ flex: 2 }}
            />
          </View>
        </View>
      </View>

      {/* Detailed Service & Variations Popup Modal (Matches Website / User App ServiceDetailModal) */}
      <Modal
        visible={Boolean(detailService)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailService(null)}
      >
        <View style={styles.detailOverlay}>
          <View style={styles.detailSheet}>
            <View style={styles.detailTopBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailTitle} numberOfLines={2}>
                  {detailService?.name}
                </Text>
                <View style={styles.detailMetaRow}>
                  <Ionicons name="star" size={13} color="#F59E0B" />
                  <Text style={styles.detailMetaText}>
                    {(detailService?.rating || 4.8).toFixed(1)}
                  </Text>
                  {detailService?.duration ? (
                    <Text style={styles.detailMetaText}>· {detailService.duration}</Text>
                  ) : null}
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setDetailService(null)}
                style={styles.closeIcon}
              >
                <Ionicons name="close" size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={detailScrollRef}
              key={detailService?.id || "empty"}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.detailScroll}
            >
              {detailService?.imageUrl ? (
                <Image
                  source={{ uri: detailService.imageUrl }}
                  style={styles.detailHeroImg}
                  resizeMode="cover"
                />
              ) : null}

              {detailService ? (
                <Text style={styles.detailStartingPrice}>
                  {t("catalog.startingFrom", { price: detailService.startingPrice })}
                </Text>
              ) : null}

              {detailService?.description ? (
                <Text style={styles.detailDescription}>{detailService.description}</Text>
              ) : null}

              {detailService ? (
                <View style={styles.variationsSection}>
                  <Text style={styles.variationsHeading}>
                    {t("catalog.selectOptionTitle", {
                      count: detailService.variations.length,
                    })}
                  </Text>
                  <Text style={styles.variationsSub}>
                    {t("catalog.selectOptionSub")}
                  </Text>

                  <View style={styles.variationCardsList}>
                    {detailService.variations.map((v) => {
                      const isVarPicked =
                        selectedReplacement?.serviceId === detailService.id &&
                        selectedReplacement?.variationId === v.id;
                      const isCurrentVar =
                        booking.serviceId === detailService.id &&
                        (booking.variationId === v.id ||
                          booking.serviceVariationId === v.id);

                      return (
                        <View
                          key={v.id}
                          style={[
                            styles.variationCard,
                            isVarPicked && styles.variationCardSelected,
                          ]}
                        >
                          {v.imageUrl || detailService.imageUrl ? (
                            <Image
                              source={{ uri: (v.imageUrl || detailService.imageUrl) as string }}
                              style={styles.variationThumb}
                            />
                          ) : (
                            <View style={styles.variationThumbPlaceholder}>
                              <Ionicons name="layers-outline" size={20} color={COLORS.primary} />
                            </View>
                          )}

                          <View style={{ flex: 1 }}>
                            <Text style={styles.variationTitle}>{v.title}</Text>
                            {v.tagline || v.description ? (
                              <Text style={styles.variationDesc} numberOfLines={3}>
                                {v.tagline || v.description}
                              </Text>
                            ) : null}
                            <View style={styles.variationPriceRow}>
                              <Text style={styles.variationPrice}>₹{Math.round(v.price)}</Text>
                              {v.originalPrice && v.originalPrice > v.price ? (
                                <Text style={styles.variationMrp}>
                                  ₹{Math.round(v.originalPrice)}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          {isCurrentVar ? (
                            <View style={styles.selectedPill}>
                              <Text style={styles.selectedPillText}>{t("common.active")}</Text>
                            </View>
                          ) : (
                            <TouchableOpacity
                              onPress={() => handleSelectVariation(detailService, v)}
                              style={[
                                styles.addBtn,
                                isVarPicked && styles.addBtnSelected,
                              ]}
                              activeOpacity={0.78}
                            >
                              <Text
                                style={[
                                  styles.addBtnText,
                                  isVarPicked && styles.addBtnTextSelected,
                                ]}
                              >
                                {isVarPicked ? t("common.selected") : t("common.add")}
                              </Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {detailService && detailService.processSteps.length > 0 ? (
                <View style={styles.processSection}>
                  <Text style={styles.variationsHeading}>{t("catalog.ourProcess")}</Text>
                  {detailService.processSteps.map((st, idx) => (
                    <View key={idx} style={styles.processRow}>
                      <View style={styles.processNumCircle}>
                        <Text style={styles.processNumText}>{idx + 1}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        {st.title ? <Text style={styles.processTitle}>{st.title}</Text> : null}
                        {st.description ? (
                          <Text style={styles.processDesc}>{st.description}</Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: SPACING.md,
    paddingTop: 48,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text },
  headerSubtitle: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  closeIcon: {
    padding: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  sectionTabs: {
    flexDirection: "row",
    margin: SPACING.md,
    backgroundColor: COLORS.backgroundSecondary,
    borderRadius: RADIUS.md,
    padding: 4,
  },
  sectionTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    alignItems: "center",
  },
  sectionTabActive: { backgroundColor: COLORS.card, elevation: 1 },
  sectionTabText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.textSecondary },
  sectionTabTextActive: { color: COLORS.primaryDark },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    marginHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: COLORS.text },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scrollContent: { padding: SPACING.md, paddingBottom: 120, gap: SPACING.sm },
  currentBox: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#E08A4C",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.xs,
  },
  currentLabel: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.primaryDark,
  },
  currentName: { ...TYPOGRAPHY.bodyBold, color: COLORS.text, marginTop: 2 },
  currentPrice: { ...TYPOGRAPHY.bodyBold, color: COLORS.primaryDark, marginTop: 2 },
  chosenBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
  },
  chosenBannerText: {
    ...TYPOGRAPHY.caption,
    fontWeight: "700",
    color: COLORS.successDark,
    flex: 1,
  },
  serviceCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },
  cardSelected: { borderColor: COLORS.primary, backgroundColor: "#FFF9F5" },
  cardImage: {
    width: 58,
    height: 58,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
  },
  cardImagePlaceholder: {
    width: 58,
    height: 58,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  cardDesc: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  varPriceRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 4,
  },
  cardPrice: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.primaryDark,
    marginTop: 3,
  },
  varCountLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    backgroundColor: "#FFFFFF",
  },
  addBtnSelected: {
    backgroundColor: COLORS.primary,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.primary,
  },
  addBtnTextSelected: {
    color: "#FFFFFF",
  },
  viewBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#F5C29B",
  },
  viewBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.primaryDark,
  },
  selectedPill: {
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  selectedPillText: { fontSize: 10, fontWeight: "800", color: COLORS.successDark },
  qtyBox: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.backgroundSecondary,
  },
  qtyBtnAdd: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  qtyNum: { ...TYPOGRAPHY.bodyBold, minWidth: 16, textAlign: "center" },
  emptyText: {
    ...TYPOGRAPHY.caption,
    textAlign: "center",
    color: COLORS.textSecondary,
    marginTop: 32,
  },
  noteLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 4,
  },
  noteInput: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    fontSize: 13,
    color: COLORS.text,
  },
  footer: {
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
  },
  summaryRow: { marginBottom: 8 },
  summaryLabel: { ...TYPOGRAPHY.caption, fontWeight: "700", color: COLORS.primaryDark },
  footerActions: { flexDirection: "row", gap: SPACING.sm },

  // Detail Service Modal (Variations Popup)
  detailOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.58)",
    justifyContent: "flex-end",
  },
  detailSheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    maxHeight: "90%",
    paddingBottom: SPACING.xl,
  },
  detailTopBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  detailTitle: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text },
  detailMetaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  detailMetaText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.textSecondary },
  detailScroll: { padding: SPACING.lg, gap: SPACING.md },
  detailHeroImg: {
    width: "100%",
    height: 170,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.backgroundSecondary,
  },
  detailStartingPrice: {
    ...TYPOGRAPHY.h3,
    fontSize: 16,
    color: COLORS.primaryDark,
  },
  detailDescription: {
    ...TYPOGRAPHY.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  variationsSection: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingTop: SPACING.md,
  },
  variationsHeading: { ...TYPOGRAPHY.h3, fontSize: 16, color: COLORS.text },
  variationsSub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: SPACING.sm,
  },
  variationCardsList: { gap: SPACING.sm },
  variationCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: SPACING.sm,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  variationCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: "#FFF9F5",
  },
  variationThumb: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
  },
  variationThumbPlaceholder: {
    width: 60,
    height: 60,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  variationTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  variationDesc: {
    ...TYPOGRAPHY.small,
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  variationPriceRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  variationPrice: { ...TYPOGRAPHY.bodyBold, fontSize: 14, color: COLORS.text },
  variationMrp: {
    fontSize: 12,
    color: COLORS.textMuted,
    textDecorationLine: "line-through",
  },
  processSection: {
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  processRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  processNumCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  processNumText: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  processTitle: { ...TYPOGRAPHY.bodyBold, fontSize: 13.5, color: COLORS.text },
  processDesc: {
    ...TYPOGRAPHY.caption,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 18,
  },
});
