import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { doc, onSnapshot } from "firebase/firestore";
import { Ionicons } from "@expo/vector-icons";
import { Header } from "../../components/common/Header";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { db } from "../../services/firebase";

function formatReadableContent(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function formatUpdatedDate(raw: any): string {
  if (!raw) return "";
  try {
    const d = typeof raw.toDate === "function" ? raw.toDate() : new Date(raw);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export const LegalScreen = ({ route, navigation }: any) => {
  const docType: "terms" | "privacy" =
    route?.params?.type === "privacy" ? "privacy" : "terms";
  const isPrivacy = docType === "privacy";

  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [updatedAtText, setUpdatedAtText] = useState("");

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "settings", "app"),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() || {};
          const rawText = isPrivacy
            ? String(data.partnerPrivacyPolicy || data.partner_privacy_policy || "")
            : String(data.partnerTerms || data.partner_terms || "");
          setContent(formatReadableContent(rawText));
          setUpdatedAtText(
            formatUpdatedDate(
              isPrivacy ? data.partnerPrivacyUpdatedAt : data.partnerTermsUpdatedAt,
            ),
          );
        } else {
          setContent("");
          setUpdatedAtText("");
        }
        setLoading(false);
      },
      () => {
        setLoading(false);
      },
    );
    return unsub;
  }, [isPrivacy]);

  const title = isPrivacy ? "Partner Privacy Policy" : "Partner Terms & Conditions";

  return (
    <View style={styles.container}>
      <Header
        title={title}
        subtitle={updatedAtText ? `Last updated: ${updatedAtText}` : "Repair Series Partner"}
        showBack
        onBack={() => navigation.goBack()}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading document…</Text>
        </View>
      ) : content ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <Text style={styles.bodyText}>{content}</Text>
          </View>
        </ScrollView>
      ) : (
        <View style={styles.center}>
          <Ionicons name="document-text-outline" size={38} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>{title}</Text>
          <Text style={styles.emptySub}>
            This document has not been published by Admin yet. Please check back later or contact
            Partner Support.
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xl,
  },
  loadingText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 10,
  },
  scrollContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: SPACING.lg,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 22,
    color: "#1E293B",
  },
  emptyTitle: {
    ...TYPOGRAPHY.h3,
    fontSize: 16,
    color: COLORS.text,
    marginTop: 10,
  },
  emptySub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 19,
  },
});
