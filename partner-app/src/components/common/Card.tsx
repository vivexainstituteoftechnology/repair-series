import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { COLORS, SPACING } from "../../config/theme";

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  variant?: "default" | "elevated" | "outlined" | "accent";
}

export const Card: React.FC<CardProps> = ({
  children,
  style,
  variant = "default",
}) => {
  const getVariantStyle = (): ViewStyle => {
    switch (variant) {
      case "elevated":
        return styles.elevated;
      case "outlined":
        return styles.outlined;
      case "accent":
        return styles.accent;
      case "default":
      default:
        return styles.defaultCard;
    }
  };

  return <View style={[styles.base, getVariantStyle(), style]}>{children}</View>;
};

const styles = StyleSheet.create({
  base: {
    borderRadius: 12,
    padding: SPACING.md,
    backgroundColor: COLORS.card,
  },
  defaultCard: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  elevated: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  outlined: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: COLORS.card,
  },
  accent: {
    borderWidth: 1,
    borderColor: COLORS.primaryLight,
    backgroundColor: COLORS.primaryLight,
  },
});
