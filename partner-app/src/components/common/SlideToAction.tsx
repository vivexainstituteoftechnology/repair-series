import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS, RADIUS, TYPOGRAPHY } from "../../config/theme";

interface SlideToActionProps {
  title: string;
  subtitle?: string;
  onComplete: () => Promise<void> | void;
  loading?: boolean;
  disabled?: boolean;
  trackColor?: string;
  thumbColor?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
}

const THUMB_SIZE = 52;
const PADDING = 4;

export const SlideToAction: React.FC<SlideToActionProps> = ({
  title,
  subtitle,
  onComplete,
  loading = false,
  disabled = false,
  trackColor = COLORS.primary,
  thumbColor = "#FFFFFF",
  iconName = "arrow-forward",
}) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const [triggered, setTriggered] = useState(false);
  const translateX = useRef(new Animated.Value(0)).current;
  const maxSlide = Math.max(0, trackWidth - THUMB_SIZE - PADDING * 2);

  const busy = loading || triggered || disabled;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !busy && maxSlide > 20,
        onMoveShouldSetPanResponder: (_, gs) =>
          !busy && maxSlide > 20 && Math.abs(gs.dx) > 4,
        onPanResponderMove: (_, gs) => {
          const clamped = Math.max(0, Math.min(gs.dx, maxSlide));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: async (_, gs) => {
          const ratio = maxSlide > 0 ? gs.dx / maxSlide : 0;
          if (ratio >= 0.8) {
            Animated.timing(translateX, {
              toValue: maxSlide,
              duration: 120,
              useNativeDriver: true,
            }).start(async () => {
              setTriggered(true);
              try {
                await onComplete();
              } finally {
                setTriggered(false);
                Animated.spring(translateX, {
                  toValue: 0,
                  useNativeDriver: true,
                  bounciness: 4,
                }).start();
              }
            });
          } else {
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 6,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [busy, maxSlide, onComplete, translateX],
  );

  const labelOpacity = useMemo(() => {
    if (maxSlide <= 0) return 1;
    return translateX.interpolate({
      inputRange: [0, maxSlide * 0.65],
      outputRange: [1, 0.2],
      extrapolate: "clamp",
    });
  }, [maxSlide, translateX]);

  const handleLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.track,
        { backgroundColor: disabled ? "#CBD5E1" : trackColor },
      ]}
    >
      <Animated.View style={[styles.labelWrap, { opacity: labelOpacity }]}>
        <Text style={styles.title}>{loading ? "Please wait..." : title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.thumb,
          {
            backgroundColor: thumbColor,
            transform: [{ translateX }],
          },
        ]}
      >
        {loading || triggered ? (
          <ActivityIndicator size="small" color={trackColor} />
        ) : (
          <Ionicons name={iconName} size={22} color={trackColor} />
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  track: {
    height: THUMB_SIZE + PADDING * 2,
    borderRadius: RADIUS.full,
    padding: PADDING,
    justifyContent: "center",
    position: "relative",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 4,
  },
  labelWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: THUMB_SIZE + 12,
  },
  title: {
    ...TYPOGRAPHY.bodyBold,
    fontSize: 15,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  subtitle: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
    color: "rgba(255,255,255,0.85)",
    marginTop: 1,
  },
  thumb: {
    position: "absolute",
    left: PADDING,
    top: PADDING,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 3,
  },
});
