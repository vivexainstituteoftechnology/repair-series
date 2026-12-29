import React, { useEffect, useMemo, useRef } from "react";
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  useWindowDimensions,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS } from "../../config/theme";
import { useLanguage } from "../../context/LanguageContext";
import { navigateToRoute } from "../../navigation/navigationRef";

const STORAGE_KEY = "rs_floating_help_pos_v1";
const PILL_WIDTH = 92;
const PILL_HEIGHT = 40;
const EDGE_MARGIN = 12;
const TAB_BAR_CLEARANCE = 72;
const DRAG_TAP_THRESHOLD_PX = 6;

const HIDDEN_ROUTES = new Set([
  "Profile",
  "PartnerSupport",
  "PartnerChat",
  "Login",
  "Register",
  "PendingApproval",
]);

interface GlobalFloatingHelpButtonProps {
  currentRouteName: string;
  visible: boolean;
}

export const GlobalFloatingHelpButton: React.FC<GlobalFloatingHelpButtonProps> = ({
  currentRouteName,
  visible,
}) => {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const bounds = useMemo(() => {
    const minX = EDGE_MARGIN;
    const maxX = Math.max(minX, screenWidth - PILL_WIDTH - EDGE_MARGIN);
    const minY = Math.max(insets.top + 12, 56);
    const maxY = Math.max(
      minY,
      screenHeight - Math.max(insets.bottom, 8) - TAB_BAR_CLEARANCE - PILL_HEIGHT,
    );
    return { minX, maxX, minY, maxY };
  }, [screenWidth, screenHeight, insets.top, insets.bottom]);

  const boundsRef = useRef(bounds);
  useEffect(() => {
    boundsRef.current = bounds;
  }, [bounds]);

  const defaultX = bounds.maxX;
  const defaultY = bounds.maxY;

  const pan = useRef(new Animated.ValueXY({ x: defaultX, y: defaultY })).current;
  const currentPosRef = useRef({ x: defaultX, y: defaultY });
  const dragStartRef = useRef({ x: defaultX, y: defaultY });
  const hydratedRef = useRef(false);

  const clamp = (x: number, y: number) => {
    const b = boundsRef.current;
    return {
      x: Math.min(b.maxX, Math.max(b.minX, x)),
      y: Math.min(b.maxY, Math.max(b.minY, y)),
    };
  };

  // Restore last dragged position once (clamped to current device screen bounds)
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active) return;
        hydratedRef.current = true;
        if (raw) {
          const parsed = JSON.parse(raw) as { x?: number; y?: number };
          if (typeof parsed.x === "number" && typeof parsed.y === "number") {
            const clamped = clamp(parsed.x, parsed.y);
            currentPosRef.current = clamped;
            pan.setValue(clamped);
            return;
          }
        }
        const initial = clamp(boundsRef.current.maxX, boundsRef.current.maxY);
        currentPosRef.current = initial;
        pan.setValue(initial);
      })
      .catch(() => {
        hydratedRef.current = true;
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-clamp when screen dimensions or safe-area insets change
  useEffect(() => {
    if (!hydratedRef.current) return;
    const clamped = clamp(currentPosRef.current.x, currentPosRef.current.y);
    currentPosRef.current = clamped;
    pan.setValue(clamped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds.minX, bounds.maxX, bounds.minY, bounds.maxY]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragStartRef.current = { ...currentPosRef.current };
      },
      onPanResponderMove: (_evt, gesture) => {
        const next = clamp(
          dragStartRef.current.x + gesture.dx,
          dragStartRef.current.y + gesture.dy,
        );
        currentPosRef.current = next;
        pan.setValue(next);
      },
      onPanResponderRelease: (_evt, gesture) => {
        const dist = Math.hypot(gesture.dx, gesture.dy);
        if (dist < DRAG_TAP_THRESHOLD_PX) {
          navigateToRoute("PartnerSupport");
          return;
        }
        const b = boundsRef.current;
        const rawX = currentPosRef.current.x;
        const snapX = rawX < (b.minX + b.maxX) / 2 ? b.minX : b.maxX;
        const target = clamp(snapX, currentPosRef.current.y);
        currentPosRef.current = target;

        Animated.spring(pan, {
          toValue: target,
          useNativeDriver: false,
          friction: 7,
          tension: 65,
        }).start();

        void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(target)).catch(() => undefined);
      },
      onPanResponderTerminate: () => {
        const clamped = clamp(currentPosRef.current.x, currentPosRef.current.y);
        currentPosRef.current = clamped;
        pan.setValue(clamped);
      },
    }),
  ).current;

  if (!visible || HIDDEN_ROUTES.has(currentRouteName)) {
    return null;
  }

  return (
    <Animated.View
      {...panResponder.panHandlers}
      accessibilityRole="button"
      accessibilityLabel="Open Partner Support"
      accessibilityHint="Tap to open help, or drag to reposition"
      style={[
        styles.pill,
        {
          transform: pan.getTranslateTransform(),
        },
      ]}
    >
      <Ionicons name="help-circle" size={16} color="#FFFFFF" />
      <Text style={styles.text} numberOfLines={1}>
        {t("common.help")}
      </Text>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 999,
    minWidth: PILL_WIDTH,
    height: PILL_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: COLORS.darkCard,
    paddingHorizontal: 14,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  text: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
