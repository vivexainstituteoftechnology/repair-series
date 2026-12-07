import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { PartnerApi } from "../../services/apiClient";
import { uploadPickedImageAsset } from "../../services/mediaUpload";

interface CompleteJobPhotosModalProps {
  visible: boolean;
  bookingId: string;
  onClose: () => void;
  onCompleted: (result: { nextStep: "COMPLETED" | "PAYMENT_COLLECTION" }) => void;
}

export const CompleteJobPhotosModal: React.FC<CompleteJobPhotosModalProps> = ({
  visible,
  bookingId,
  onClose,
  onCompleted,
}) => {
  const [photos, setPhotos] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [uploadingIndex, setUploadingIndex] = useState<number | "new" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pickAndUpload = async (useCamera: boolean, replaceAt?: number) => {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (perm.status !== "granted") {
          Alert.alert("Permission Required", "Camera access is needed for job completion photos.");
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (perm.status !== "granted") {
          Alert.alert("Permission Required", "Gallery access is needed to pick completion photos.");
          return;
        }
      }

      setUploadingIndex(replaceAt ?? "new");
      const pickerOptions: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.5,
        base64: Platform.OS === "web",
      };
      const res = useCamera
        ? await ImagePicker.launchCameraAsync(pickerOptions)
        : await ImagePicker.launchImageLibraryAsync(pickerOptions);

      if (!res.canceled && res.assets && res.assets.length > 0) {
        const asset = res.assets[0];
        const uploadedUrl = await uploadPickedImageAsset(asset, {
          kind: "booking-complete",
          bookingId,
          slot: replaceAt != null ? `complete-${replaceAt + 1}` : `complete-${photos.length + 1}`,
        });

        setPhotos((prev) => {
          const next = [...prev];
          if (replaceAt != null && replaceAt >= 0 && replaceAt < next.length) {
            next[replaceAt] = uploadedUrl;
          } else {
            next.push(uploadedUrl);
          }
          return next.slice(0, 6);
        });
      }
    } catch (err: any) {
      Alert.alert("Upload Failed", err?.message || "Please try capturing the photo again.");
    } finally {
      setUploadingIndex(null);
    }
  };

  const handleAddSource = (replaceAt?: number) => {
    Alert.alert(
      replaceAt != null ? "Replace Photo" : "Add Completion Photo",
      "Capture or pick clear photo of the finished repair:",
      [
        { text: "Take Photo", onPress: () => void pickAndUpload(true, replaceAt) },
        { text: "Choose from Gallery", onPress: () => void pickAndUpload(false, replaceAt) },
        { text: "Cancel", style: "cancel" },
      ],
    );
  };

  const handleRemove = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    if (photos.length === 0) {
      Alert.alert("Photo Required", "Please upload at least one completed service photo.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await PartnerApi.saveCompletionPhotos({
        bookingId,
        photoUrls: photos,
        notes: notes.trim() || undefined,
      });
      setPhotos([]);
      setNotes("");
      onClose();
      onCompleted({
        nextStep: res?.alreadyPaid ? "COMPLETED" : "PAYMENT_COLLECTION",
      });
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not submit completion photos.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Job Completion Photos</Text>
              <Text style={styles.subtitle}>
                Upload clear photos of the repaired appliance / installation (min 1, max 6)
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.grid}>
            {photos.map((url, idx) => (
              <View key={`${url}-${idx}`} style={styles.photoCard}>
                <Image source={{ uri: url }} style={styles.photoImg} />
                {uploadingIndex === idx ? (
                  <View style={styles.photoOverlay}>
                    <ActivityIndicator color="#FFFFFF" />
                  </View>
                ) : (
                  <View style={styles.photoActions}>
                    <TouchableOpacity
                      onPress={() => handleAddSource(idx)}
                      style={styles.photoActionPill}
                    >
                      <Ionicons name="refresh" size={14} color="#FFFFFF" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleRemove(idx)}
                      style={[styles.photoActionPill, { backgroundColor: COLORS.danger }]}
                    >
                      <Ionicons name="trash" size={14} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}

            {photos.length < 6 ? (
              <TouchableOpacity
                onPress={() => handleAddSource()}
                disabled={uploadingIndex !== null}
                style={styles.addCard}
              >
                {uploadingIndex === "new" ? (
                  <>
                    <ActivityIndicator color={COLORS.primary} />
                    <Text style={styles.addText}>Uploading...</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="camera-outline" size={28} color={COLORS.primary} />
                    <Text style={styles.addText}>Add Photo</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : null}
          </ScrollView>

          <Text style={styles.label}>Completion Notes (Optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Cooling tested cleanly, zero leakage verified"
            placeholderTextColor={COLORS.textTertiary}
            style={styles.input}
          />

          <View style={styles.footer}>
            <Button
              title="Cancel"
              variant="outline"
              size="md"
              disabled={submitting || uploadingIndex !== null}
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <Button
              title={`Confirm & Continue (${photos.length})`}
              variant="primary"
              size="md"
              loading={submitting}
              disabled={submitting || uploadingIndex !== null || photos.length === 0}
              onPress={handleSubmit}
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
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    maxHeight: "88%",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: SPACING.md,
  },
  title: { ...TYPOGRAPHY.h2, fontSize: 18, color: COLORS.text },
  subtitle: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, marginTop: 2 },
  closeBtn: {
    padding: 6,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.backgroundSecondary,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingVertical: SPACING.xs,
    marginBottom: SPACING.md,
  },
  photoCard: {
    width: "30.5%",
    aspectRatio: 1,
    borderRadius: RADIUS.md,
    overflow: "hidden",
    backgroundColor: COLORS.backgroundSecondary,
    position: "relative",
  },
  photoImg: { width: "100%", height: "100%" },
  photoOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  photoActions: {
    position: "absolute",
    top: 4,
    right: 4,
    flexDirection: "row",
    gap: 4,
  },
  photoActionPill: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(15, 23, 42, 0.78)",
    alignItems: "center",
    justifyContent: "center",
  },
  addCard: {
    width: "30.5%",
    aspectRatio: 1,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: COLORS.primarySoft,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  addText: { ...TYPOGRAPHY.small, fontWeight: "700", color: COLORS.primaryDark },
  label: {
    ...TYPOGRAPHY.small,
    fontWeight: "700",
    color: COLORS.text,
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
  footer: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
});
