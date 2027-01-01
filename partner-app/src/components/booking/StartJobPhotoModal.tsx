import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Button } from "../common/Button";
import { AppImage } from "../common/AppImage";
import { uploadPickedImageAsset } from "../../services/mediaUpload";

interface StartJobPhotoModalProps {
  visible: boolean;
  bookingId: string;
  onClose: () => void;
  onCaptured: (photoUrl: string) => void;
}

export function StartJobPhotoModal({
  visible,
  bookingId,
  onClose,
  onCaptured,
}: StartJobPhotoModalProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const captureLivePhoto = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== "granted") {
        Alert.alert(
          "Camera Permission Required",
          "Live camera access is mandatory to start the job. Gallery uploads are not allowed.",
          [
            { text: "Open Settings", onPress: () => void Linking.openSettings() },
            { text: "Cancel", style: "cancel" },
          ],
        );
        return;
      }

      setCapturing(true);
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.6,
        base64: Platform.OS === "web",
      });

      if (!res.canceled && res.assets && res.assets.length > 0) {
        const uploadedUrl = await uploadPickedImageAsset(res.assets[0], {
          kind: "booking-start",
          bookingId,
          slot: "start-1",
        });
        setPhotoUrl(uploadedUrl);
        // Auto-proceed straight to sending the Start OTP without an extra button tap
        onCaptured(uploadedUrl);
      }
    } catch (err: any) {
      Alert.alert(
        "Camera Capture Failed",
        err?.message || "Could not capture and upload live start photo. Please try again.",
      );
    } finally {
      setCapturing(false);
    }
  };

  const handleContinue = () => {
    if (!photoUrl) {
      Alert.alert("Live Photo Required", "Capture a live photo before entering customer OTP.");
      return;
    }
    onCaptured(photoUrl);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Live Job-Start Photo</Text>
              <Text style={styles.subtitle}>
                Capture a live photo of the appliance/site before OTP verification. Gallery upload is disabled.
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {photoUrl ? (
            <View style={styles.previewWrap}>
              <AppImage
                uri={photoUrl}
                targetWidth={600}
                style={styles.previewImg}
                componentName="StartJobPhotoModal"
              />
              <TouchableOpacity
                onPress={captureLivePhoto}
                disabled={capturing}
                style={styles.retakeBtn}
              >
                <Ionicons name="camera-outline" size={16} color={COLORS.primary} />
                <Text style={styles.retakeText}>Retake Live Photo</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={captureLivePhoto}
              disabled={capturing}
              style={styles.captureBox}
            >
              {capturing ? (
                <>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                  <Text style={styles.captureText}>Uploading live photo...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="camera" size={34} color={COLORS.primary} />
                  <Text style={styles.captureTitle}>Open Live Camera</Text>
                  <Text style={styles.captureText}>Tap to take a fresh photo now</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          <Button
            title={capturing ? "Uploading..." : "Continue to OTP Verification"}
            variant="primary"
            size="lg"
            disabled={!photoUrl || capturing}
            onPress={handleContinue}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: SPACING.xl,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.lg,
    elevation: 8,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { ...TYPOGRAPHY.h2, color: COLORS.text },
  subtitle: { ...TYPOGRAPHY.caption, color: COLORS.textSecondary, marginTop: 4 },
  closeBtn: { padding: 6 },
  captureBox: {
    height: 180,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: SPACING.lg,
  },
  captureTitle: { ...TYPOGRAPHY.bodyBold, color: COLORS.primaryDark },
  captureText: { ...TYPOGRAPHY.small, color: COLORS.textSecondary, textAlign: "center" },
  previewWrap: { gap: SPACING.sm },
  previewImg: {
    width: "100%",
    height: 200,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.background,
  },
  retakeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  retakeText: { ...TYPOGRAPHY.bodyBold, fontSize: 13, color: COLORS.primary },
});
