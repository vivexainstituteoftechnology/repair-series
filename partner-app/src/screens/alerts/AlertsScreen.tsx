import React from "react";
import { View, ScrollView, StyleSheet } from "react-native";
import { useLanguage } from "../../context/LanguageContext";
import { COLORS, SPACING } from "../../config/theme";
import { Header } from "../../components/common/Header";
import { PartnerLiveNotificationsList } from "../../components/alerts/PartnerLiveNotificationsList";

/**
 * Partner In-App Notifications screen.
 * Intentionally displays ONLY Admin Panel broadcasts/announcements so partners
 * see important team messages without routine booking/system auto-log clutter.
 * All booking, payment, and status alerts continue arriving via push notifications.
 */
export const AlertsScreen = ({ navigation }: any) => {
  const { t } = useLanguage();

  return (
    <View style={styles.container}>
      <Header
        title={t("alerts.title")}
        subtitle="Admin announcements & updates"
        showBack
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        <PartnerLiveNotificationsList />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xxxl,
  },
});
