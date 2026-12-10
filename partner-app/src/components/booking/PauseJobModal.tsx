import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { DocumentUploader } from "../common/DocumentUploader";
import { PartnerApi } from "../../services/apiClient";

const PAUSE_REASONS = [
  "Spare part unavailable / need procurement",
  "Customer unavailable / requested follow-up",
  "Additional technician or special tool required",
  "External issue (power / water / building access)",
  "Other operational reason",
];

function next7DateKeys(): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  const base = new Date();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(base.getTime() + i * 86400_000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const key = `${y}-${m}-${day}`;
    const label =
      i === 0
        ? "Today"
        : i === 1
          ? "Tomorrow"
          : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    out.push({ key, label });
  }
  return out;
}

interface PauseJobModalProps {
  visible: boolean;
  bookingId: string;
  onClose: () => void;
  onSuccess?: () => void;
}

interface FreeReturnSlotOption {
  id?: string;
  slotIndex: number;
  startMin?: number;
  endMin?: number;
  label: string;
  slotDocId?: string;
}

export const PauseJobModal: React.FC<PauseJobModalProps> = ({
  visible,
  bookingId,
  onClose,
  onSuccess,
}) => {
  const dates = useMemo(() => next7DateKeys(), []);
  const [reason, setReason] = useState(PAUSE_REASONS[0]);
  const [notes, setNotes] = useState("");
  const [damagedUrl, setDamagedUrl] = useState("");
  const [selectedDate, setSelectedDate] = useState(dates[0]?.key || "");
  const [selectedSlot, setSelectedSlot] = useState<FreeReturnSlotOption | null>(null);
  const [freeSlots, setFreeSlots] = useState<FreeReturnSlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible || !selectedDate) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedSlot(null);

    PartnerApi.getPartnerFreeSlots(selectedDate, bookingId)
      .then((res) => {
        if (!cancelled) {
          setFreeSlots(res.slots || []);
        }
      })
      .catch(() => {
        if (!cancelled) setFreeSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [visible, selectedDate, bookingId]);

  const handleSubmit = async () => {
    if (!damagedUrl) {
      Alert.alert("Photo Required", "Please capture or upload a photo of the damaged part or issue.");
      return;
    }
    if (!selectedDate || !selectedSlot) {
      Alert.alert("Return Slot Required", "Please choose a free return date and time slot.");
      return;
    }
    setSubmitting(true);
    try {
      await PartnerApi.requestPauseJob({
        bookingId,
        reason,
        notes: notes.trim() || undefined,
        damagedPartImageUrl: damagedUrl,
        expectedReturnDate: selectedDate,
        expectedReturnSlotIndex: selectedSlot.slotIndex,
        expectedReturnSlotId: selectedSlot.id,
        expectedReturnStartMin: selectedSlot.startMin,
        expectedReturnEndMin: selectedSlot.endMin,
        expectedReturnSlotLabel: selectedSlot.label,
      });
      Alert.alert(
        "Pause Request Sent",
        "Customer has been notified to approve your return date & time slot.",
      );
      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert("Could Not Request Pause", err?.message || "Please try a different return slot.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Pause Job &amp; Return Schedule</Text>
            <Text style={styles.headerSubtitle}>
              Customer approval is required before pausing this job
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={COLORS.text} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={styles.label}>Select Reason *</Text>
          <View style={styles.reasonList}>
            {PAUSE_REASONS.map((r) => (
              <TouchableOpacity
                key={r}
                onPress={() => setReason(r)}
                style={[styles.reasonRow, reason === r && styles.reasonRowActive]}
              >
                <Ionicons
                  name={reason === r ? "radio-button-on" : "radio-button-off"}
                  size={18}
                  color={reason === r ? COLORS.primary : COLORS.textTertiary}
                />
                <Text style={styles.reasonText}>{r}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Additional Notes (Optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Describe required spare part or return notes..."
            placeholderTextColor={COLORS.textTertiary}
            multiline
            style={styles.notesInput}
          />

          <View style={{ marginBottom: SPACING.md }}>
            <DocumentUploader
              label="Damaged Part / Issue Photo Evidence"
              description="Shared with the customer & admin for transparent pause verification"
              value={damagedUrl}
              uploadKind="booking-pause-damaged"
              bookingId={bookingId}
              onUpload={setDamagedUrl}
              onRemove={() => setDamagedUrl("")}
            />
          </View>

          <Text style={styles.label}>Expected Return Date *</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: SPACING.md }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {dates.map((d) => {
                const active = selectedDate === d.key;
                return (
                  <TouchableOpacity
                    key={d.key}
                    onPress={() => setSelectedDate(d.key)}
                    style={[styles.dateChip, active && styles.dateChipActive]}
                  >
                    <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>
                      {d.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <Text style={styles.label}>Choose Available Return Slot *</Text>
          {loadingSlots ? (
            <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 16 }} />
          ) : freeSlots.length === 0 ? (
            <View style={styles.noSlotsBox}>
              <Text style={styles.noSlotsText}>
                No free slots left on {selectedDate}. Select another date above.
              </Text>
            </View>
          ) : (
            <View style={styles.slotsGrid}>
              {freeSlots.map((slot) => {
                const slotKey =
                  slot.id || `${slot.slotIndex}_${slot.startMin ?? ""}_${slot.label}`;
                const selectedKey = selectedSlot
                  ? selectedSlot.id ||
                    `${selectedSlot.slotIndex}_${selectedSlot.startMin ?? ""}_${selectedSlot.label}`
                  : "";
                const active = selectedKey === slotKey;
                return (
                  <TouchableOpacity
                    key={slotKey}
                    onPress={() => setSelectedSlot(slot)}
                    style={[styles.slotChip, active && styles.slotChipActive]}
                  >
                    <Text style={[styles.slotChipText, active && styles.slotChipTextActive]}>
                      {slot.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <Button
            title="Cancel"
            variant="outline"
            size="md"
            disabled={submitting}
            onPress={onClose}
            style={{ flex: 1 }}
          />
          <Button
            title="Send Pause Request"
            variant="primary"
            size="md"
            loading={submitting}
            disabled={submitting || !damagedUrl || !selectedSlot}
            onPress={handleSubmit}
            style={{ flex: 2 }}
          />
        </View>
      </View>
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
  closeBtn: {
    padding: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  scrollContent: { padding: SPACING.md, paddingBottom: 110 },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 6,
  },
  reasonList: { gap: 8, marginBottom: SPACING.md },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
  },
  reasonRowActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  reasonText: { ...TYPOGRAPHY.small, fontWeight: "600", color: COLORS.text, flex: 1 },
  notesInput: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    minHeight: 68,
    textAlignVertical: "top",
    marginBottom: SPACING.md,
    fontSize: 13,
    color: COLORS.text,
  },
  dateChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  dateChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  dateChipText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.text },
  dateChipTextActive: { color: "#FFFFFF" },
  slotsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  slotChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  slotChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  slotChipText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.text },
  slotChipTextActive: { color: COLORS.primaryDark },
  noSlotsBox: {
    backgroundColor: COLORS.warningLight,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  noSlotsText: { ...TYPOGRAPHY.small, color: COLORS.warningDark, fontWeight: "600" },
  footer: {
    flexDirection: "row",
    gap: SPACING.sm,
    padding: SPACING.md,
    paddingBottom: SPACING.xl,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});
