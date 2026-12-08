import React, { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { LANGUAGE_OPTIONS, SupportedLanguage } from "../../i18n/types";
import { useLanguage } from "../../context/LanguageContext";
import { APP_INFO } from "../../config/env";

export const AppSettingsScreen = ({ navigation }: any) => {
  const { language, setLanguage, t } = useLanguage();
  const [savingCode, setSavingCode] = useState<SupportedLanguage | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSelect = async (code: SupportedLanguage, label: string) => {
    setSavingCode(code);
    await setLanguage(code, { syncProfile: true });
    setSavingCode(null);
    setFeedback(t("settings.languageUpdated", { name: label }));
  };

  return (
    <View style={styles.container}>
      <Header
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.iconCircle}>
              <Ionicons name="language" size={20} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>{t("settings.languageSection")}</Text>
              <Text style={styles.sectionHint}>{t("settings.languageHint")}</Text>
            </View>
          </View>

          {feedback ? (
            <View style={styles.feedbackBanner}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.successDark} />
              <Text style={styles.feedbackText}>{feedback}</Text>
            </View>
          ) : null}

          <View style={styles.languageList}>
            {LANGUAGE_OPTIONS.map((opt) => {
              const selected = language === opt.code;
              const busy = savingCode === opt.code;
              return (
                <TouchableOpacity
                  key={opt.code}
                  activeOpacity={0.78}
                  disabled={busy}
                  onPress={() => void handleSelect(opt.code, opt.nativeName)}
                  style={[styles.languageRow, selected && styles.languageRowSelected]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.nativeName, selected && styles.nativeNameSelected]}>
                      {opt.nativeName}
                    </Text>
                    {opt.englishName !== opt.nativeName ? (
                      <Text style={styles.englishName}>{opt.englishName}</Text>
                    ) : null}
                  </View>
                  {busy ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : selected ? (
                    <Ionicons name="checkmark-circle" size={22} color={COLORS.primary} />
                  ) : (
                    <View style={styles.radioEmpty} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.infoNote}>
          <Ionicons name="cloud-done-outline" size={18} color={COLORS.textSecondary} />
          <Text style={styles.infoNoteText}>
            {t("settings.syncNote")} · v{APP_INFO.version}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: SPACING.md, paddingBottom: SPACING.xxxl, gap: SPACING.md },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: { ...TYPOGRAPHY.h3, color: COLORS.text },
  sectionHint: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 18,
  },
  feedbackBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.successLight,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.md,
  },
  feedbackText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.successDark,
    fontWeight: "700",
    flex: 1,
  },
  languageList: {
    gap: SPACING.xs,
  },
  languageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  languageRowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  nativeName: {
    ...TYPOGRAPHY.body,
    fontWeight: "700",
    color: COLORS.text,
  },
  nativeNameSelected: {
    color: COLORS.primaryDark,
  },
  englishName: {
    ...TYPOGRAPHY.small,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  radioEmpty: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  infoNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SPACING.sm,
  },
  infoNoteText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    flex: 1,
  },
});
