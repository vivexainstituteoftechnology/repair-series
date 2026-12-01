import React, { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";

export const PartnerSplashScreen: React.FC<{ onFinish: () => void }> = ({
  onFinish,
}) => {
  const logoScale = useRef(new Animated.Value(0.88)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const brandOpacity = useRef(new Animated.Value(0)).current;
  const brandY = useRef(new Animated.Value(12)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!mounted) return;
        if (reduced) {
          logoScale.setValue(1);
          logoOpacity.setValue(1);
          brandOpacity.setValue(1);
          brandY.setValue(0);
          taglineOpacity.setValue(1);
          const timer = setTimeout(() => {
            if (mounted) onFinish();
          }, 550);
          return () => clearTimeout(timer);
        }

        Animated.sequence([
          Animated.parallel([
            Animated.timing(logoOpacity, {
              toValue: 1,
              duration: 380,
              useNativeDriver: true,
            }),
            Animated.timing(logoScale, {
              toValue: 1,
              duration: 420,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(brandOpacity, {
              toValue: 1,
              duration: 320,
              useNativeDriver: true,
            }),
            Animated.timing(brandY, {
              toValue: 0,
              duration: 320,
              useNativeDriver: true,
            }),
          ]),
          Animated.timing(taglineOpacity, {
            toValue: 1,
            duration: 280,
            useNativeDriver: true,
          }),
          Animated.delay(750),
          Animated.timing(screenOpacity, {
            toValue: 0,
            duration: 320,
            useNativeDriver: true,
          }),
        ]).start(() => {
          if (mounted) onFinish();
        });
      })
      .catch(() => {
        setTimeout(() => {
          if (mounted) onFinish();
        }, 1200);
      });

    const safety = setTimeout(() => {
      if (mounted) onFinish();
    }, 3000);

    return () => {
      mounted = false;
      clearTimeout(safety);
    };
  }, [brandOpacity, brandY, logoOpacity, logoScale, onFinish, screenOpacity, taglineOpacity]);

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity }]}>
      <Animated.View
        style={[
          styles.logoWrap,
          { opacity: logoOpacity, transform: [{ scale: logoScale }] },
        ]}
      >
        <Image
          source={require("../../../assets/icon.png")}
          style={styles.logo}
          resizeMode="contain"
        />
      </Animated.View>

      <Animated.View
        style={{
          opacity: brandOpacity,
          transform: [{ translateY: brandY }],
          alignItems: "center",
        }}
      >
        <Text style={styles.title}>Repair Series Partner</Text>
      </Animated.View>

      <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
        CERTIFIED TECHNICIAN DISPATCH
      </Animated.Text>
    </Animated.View>
  );
};

export const PartnerBootSkeleton: React.FC = () => (
  <View style={styles.skeletonWrap}>
    <View style={styles.skeletonHeader} />
    <View style={styles.skeletonCardLg} />
    <View style={styles.skeletonRow}>
      <View style={styles.skeletonStat} />
      <View style={styles.skeletonStat} />
    </View>
    <View style={styles.skeletonCardMd} />
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#C45508",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  logoWrap: {
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: "#F8F6F4",
    padding: 12,
    marginBottom: 18,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.4,
  },
  tagline: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
    color: "#FDE7DD",
  },
  skeletonWrap: {
    flex: 1,
    backgroundColor: "#F8F6F4",
    padding: 18,
    paddingTop: 56,
    gap: 14,
  },
  skeletonHeader: {
    height: 44,
    borderRadius: 14,
    backgroundColor: "#E5E7EB",
  },
  skeletonCardLg: {
    height: 150,
    borderRadius: 20,
    backgroundColor: "#E5E7EB",
  },
  skeletonRow: {
    flexDirection: "row",
    gap: 12,
  },
  skeletonStat: {
    flex: 1,
    height: 96,
    borderRadius: 16,
    backgroundColor: "#E5E7EB",
  },
  skeletonCardMd: {
    height: 118,
    borderRadius: 18,
    backgroundColor: "#E5E7EB",
  },
});
