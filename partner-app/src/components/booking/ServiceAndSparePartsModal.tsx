import React, { useEffect, useMemo, useState } from "react";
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
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../services/firebase";
import { PartnerApi } from "../../services/apiClient";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { BookingDoc } from "../../types/booking";

interface CatalogService {
  id: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  categoryId?: string;
}

interface CatalogSparePart {
  id: string;
  title: string;
  price: number;
  imageUrl?: string;
  categoryId?: string;
}

interface ServiceAndSparePartsModalProps {
  visible: boolean;
  booking: BookingDoc;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ServiceAndSparePartsModal: React.FC<ServiceAndSparePartsModalProps> = ({
  visible,
  booking,
  onClose,
  onSuccess,
}) => {
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState<"spare" | "main">("spare");
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState("");

  const [mainServices, setMainServices] = useState<CatalogService[]>([]);
  const [spareCatalog, setSpareCatalog] = useState<CatalogSparePart[]>([]);

  const [selectedReplacementId, setSelectedReplacementId] = useState<string | null>(null);
  const [spareQtyMap, setSpareQtyMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoadingCatalog(true);
    setSelectedReplacementId(null);
    setSpareQtyMap({});
    setNotes("");

    (async () => {
      try {
        const [svcSnap, spareSnap] = await Promise.all([
          getDocs(collection(db, "services")),
          getDocs(collection(db, "additionalServices")),
        ]);

        const svcRows: CatalogService[] = [];
        svcSnap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          if (data.isActive === false || data.active === false) return;
          svcRows.push({
            id: d.id,
            name: String(data.name || data.title || "Service").trim(),
            description: String(data.description || data.shortDescription || "").trim(),
            price: Number(data.price ?? data.basePrice ?? 0),
            imageUrl: String(data.imageUrl || data.image || ""),
            categoryId: String(data.categoryId || data.category_id || ""),
          });
        });

        const spareRows: CatalogSparePart[] = [];
        spareSnap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          if (data.isActive === false || data.active === false) return;
          spareRows.push({
            id: d.id,
            title: String(data.title || data.serviceName || data.name || "Spare Part").trim(),
            price: Number(data.price ?? data.basePrice ?? 0),
            imageUrl: String(data.imageUrl || data.image || ""),
            categoryId: String(data.categoryId || ""),
          });
        });

        if (!cancelled) {
          setMainServices(
            svcRows.sort((a, b) => {
              const aMatch = booking.categoryId && a.categoryId === booking.categoryId ? -1 : 0;
              const bMatch = booking.categoryId && b.categoryId === booking.categoryId ? -1 : 0;
              return aMatch - bMatch || a.name.localeCompare(b.name);
            }),
          );
          setSpareCatalog(spareRows.sort((a, b) => a.title.localeCompare(b.title)));
        }
      } catch (err: any) {
        if (!cancelled) {
          Alert.alert("Catalog Error", err?.message || "Could not load services and spare parts.");
        }
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, booking.categoryId]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mainServices;
    return mainServices.filter(
      (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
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
  const selectedReplacement = mainServices.find((s) => s.id === selectedReplacementId) || null;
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
      Alert.alert("Error", err?.message || "Could not continue work stage.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendApproval = async () => {
    if (!hasAnyChange) {
      Alert.alert("No Changes Selected", "Select spare parts or a main service update, or tap Skip.");
      return;
    }
    setSubmitting(true);
    try {
      await PartnerApi.proposeJobChanges({
        bookingId: booking.id,
        replacementService: selectedReplacement
          ? { serviceId: selectedReplacement.id, title: selectedReplacement.name }
          : null,
        proposedSpareParts: selectedSpareEntries.map((x) => ({
          id: x.id,
          quantity: x.quantity,
        })),
        notes: notes.trim() || undefined,
      });
      Alert.alert(
        "Sent to Customer",
        "Customer has been notified to review and approve the updated bill.",
      );
      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert("Failed", err?.message || "Could not send customer approval request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Services &amp; Spare Parts</Text>
            <Text style={styles.headerSubtitle}>
              Review scope or propose customer-approved updates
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
              Spare Parts ({selectedSpareEntries.length})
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
              Main Services {selectedReplacement ? "(1)" : ""}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={COLORS.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={
              activeSection === "spare"
                ? "Search spare parts (capacitor, PCB, gas...)"
                : "Search main repair services..."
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
                  <Text style={styles.currentLabel}>CURRENT MAIN SERVICE</Text>
                  <Text style={styles.currentName}>{booking.serviceName}</Text>
                  <Text style={styles.currentPrice}>
                    ₹{Number(booking.servicePrice ?? booking.amount ?? 0)}
                  </Text>
                </View>
                {filteredServices.map((svc) => {
                  const isCurrent = svc.id === booking.serviceId;
                  const isPicked = svc.id === selectedReplacementId;
                  return (
                    <TouchableOpacity
                      key={svc.id}
                      disabled={isCurrent}
                      onPress={() =>
                        setSelectedReplacementId((curr) => (curr === svc.id ? null : svc.id))
                      }
                      style={[
                        styles.serviceCard,
                        isPicked && styles.cardSelected,
                        isCurrent && { opacity: 0.65 },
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
                        <View style={styles.cardTitleRow}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {svc.name}
                          </Text>
                          {isCurrent ? (
                            <View style={styles.selectedPill}>
                              <Text style={styles.selectedPillText}>Active</Text>
                            </View>
                          ) : isPicked ? (
                            <View style={[styles.selectedPill, { backgroundColor: COLORS.primary }]}>
                              <Text style={[styles.selectedPillText, { color: "#fff" }]}>
                                Selected
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {svc.description ? (
                          <Text style={styles.cardDesc} numberOfLines={2}>
                            {svc.description}
                          </Text>
                        ) : null}
                        <Text style={styles.cardPrice}>₹{svc.price}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </>
            ) : filteredSpares.length === 0 ? (
              <Text style={styles.emptyText}>No spare parts matched your search.</Text>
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
                      <Text style={styles.cardPrice}>₹{part.price} per unit (Catalog)</Text>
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
                <Text style={styles.noteLabel}>Partner Note for Customer (Optional)</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="e.g. Damaged capacitor found during inspection"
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
                {selectedReplacement ? `Service: ₹${selectedReplacement.price}  ` : ""}
                {spareSubtotal > 0 ? `Spare Parts: ₹${spareSubtotal}` : ""}
              </Text>
            </View>
          ) : null}
          <View style={styles.footerActions}>
            <Button
              title="Skip"
              variant="outline"
              size="md"
              disabled={submitting}
              onPress={handleSkip}
              style={{ flex: 1 }}
            />
            <Button
              title="Request Customer Approval"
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
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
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
  headerTitle: {
    ...TYPOGRAPHY.h2,
    fontSize: 18,
    color: COLORS.text,
  },
  headerSubtitle: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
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
  sectionTabActive: {
    backgroundColor: COLORS.card,
    elevation: 1,
  },
  sectionTabText: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.textSecondary,
  },
  sectionTabTextActive: {
    color: COLORS.primaryDark,
  },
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
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 13,
    color: COLORS.text,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: 120,
    gap: SPACING.sm,
  },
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
  currentName: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.text,
    marginTop: 2,
  },
  currentPrice: {
    ...TYPOGRAPHY.bodyBold,
    color: COLORS.primaryDark,
    marginTop: 2,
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
  cardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: "#FFF9F5",
  },
  cardImage: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.backgroundSecondary,
  },
  cardImagePlaceholder: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  cardTitle: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 14,
    color: COLORS.text,
    flex: 1,
  },
  cardDesc: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  cardPrice: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 13,
    color: COLORS.primaryDark,
    marginTop: 3,
  },
  selectedPill: {
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  selectedPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.successDark,
  },
  qtyBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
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
  qtyBtnAdd: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  qtyNum: {
    ...TYPOGRAPHY.bodyBold,
    minWidth: 16,
    textAlign: "center",
  },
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
  summaryRow: {
    marginBottom: 8,
  },
  summaryLabel: {
    ...TYPOGRAPHY.caption,
    fontWeight: "700",
    color: COLORS.primaryDark,
  },
  footerActions: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
});
