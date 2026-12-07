import React, { useState } from "react";
import { Alert, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { DocumentUploader } from "../common/DocumentUploader";
import { PartnerApi } from "../../services/apiClient";
import { BookingDoc } from "../../types/booking";

interface ResumeJobModalProps {
  visible: boolean;
  booking: BookingDoc;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ResumeJobModal: React.FC<ResumeJobModalProps> = ({
  visible,
  booking,
  onClose,
  onSuccess,
}) => {
  const [photoUrl, setPhotoUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleResume = async () => {
    if (!photoUrl) {
      Alert.alert("Progress Photo Required", "Upload a photo showing the replacement part or resumed work.");
      return;
    }
    setSubmitting(true);
    try {
      await PartnerApi.resumePausedJob({
        bookingId: booking.id,
        resumePartImageUrl: photoUrl,
        notes: notes.trim() || undefined,
      });
      Alert.alert("Job Resumed", "Customer notified. Work is now back in progress.");
      setPhotoUrl("");
      setNotes("");
      onSuccess?.();
      onClose();
    } catch (err: any) {
      Alert.alert("Cannot Resume Job", err?.message || "Please verify booking status and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Resume Paused Job</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {booking.currentPause ? (
            <View style={styles.pauseBanner}>
              <Text style={styles.pauseBannerText}>
                Paused Reason: {booking.currentPause.reason}
              </Text>
              <Text style={styles.pauseBannerSub}>
                Return Slot: {booking.currentPause.expectedReturnDate} ·{" "}
                {booking.currentPause.expectedReturnSlotLabel}
              </Text>
            </View>
          ) : null}

          <DocumentUploader
            label="Fresh Work / Replacement Part Photo"
            description="Visible in customer timeline & operations log before resumption"
            value={photoUrl}
            uploadKind="booking-pause-resume"
            bookingId={booking.id}
            onUpload={setPhotoUrl}
            onRemove={() => setPhotoUrl("")}
          />

          <Text style={styles.label}>Resume Notes (Optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Installed new OEM fan motor and testing cooling"
            placeholderTextColor={COLORS.textTertiary}
            style={styles.input}
          />

          <View style={styles.actions}>
            <Button
              title="Cancel"
              variant="outline"
              size="md"
              disabled={submitting}
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <Button
              title="Upload Photo & Resume Job"
              variant="primary"
              size="md"
              loading={submitting}
              disabled={submitting || !photoUrl}
              onPress={handleResume}
              style={{ flex: 2 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: SPACING.md,
  },
  title: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  pauseBanner: {
    backgroundColor: "#F5F3FF",
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: "#DDD6FE",
    marginBottom: SPACING.md,
  },
  pauseBannerText: { ...TYPOGRAPHY.small, fontWeight: "700", color: "#5B21B6" },
  pauseBannerSub: { ...TYPOGRAPHY.small, color: "#6D28D9", marginTop: 2 },
  label: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: SPACING.sm,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.backgroundSecondary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    fontSize: 13,
    color: COLORS.text,
    marginBottom: SPACING.md,
  },
  actions: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
});
