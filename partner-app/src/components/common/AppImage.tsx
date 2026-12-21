import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ImageProps,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  appendNativeRetryQuery,
  optimizeNativeCloudinaryUrl,
} from "../../utils/imageUrl";
import { COLORS } from "../../config/theme";

const MAX_RETRIES = 2;

export interface AppImageProps extends Omit<ImageProps, "source"> {
  uri?: string | null;
  targetWidth?: number;
  containerStyle?: StyleProp<ViewStyle>;
  fallbackIconName?: keyof typeof Ionicons.glyphMap;
  fallbackIconSize?: number;
  fallbackIconColor?: string;
  componentName?: string;
}

/**
 * Resilient React Native image component:
 * - Upgrades known CDN http:// URLs to https:// and applies Cloudinary f_auto,q_auto,w_...
 * - Shows a subtle loading indicator while fetching
 * - Retries up to 2 times on transient network failure
 * - Displays a clean vector icon fallback on permanent failure
 */
export function AppImage({
  uri,
  targetWidth = 600,
  style,
  containerStyle,
  fallbackIconName = "image-outline",
  fallbackIconSize = 22,
  fallbackIconColor = COLORS.textTertiary,
  componentName = "AppImage",
  resizeMode = "cover",
  ...rest
}: AppImageProps) {
  const optimized = useMemo(
    () => optimizeNativeCloudinaryUrl(uri || "", targetWidth),
    [uri, targetWidth],
  );
  const [retryCount, setRetryCount] = useState(0);
  const [loading, setLoading] = useState(Boolean(optimized));
  const [failed, setFailed] = useState(!optimized);

  useEffect(() => {
    setRetryCount(0);
    setLoading(Boolean(optimized));
    setFailed(!optimized);
  }, [optimized]);

  const activeUri = useMemo(() => {
    if (!optimized || failed) return "";
    return retryCount > 0 ? appendNativeRetryQuery(optimized, retryCount) : optimized;
  }, [optimized, failed, retryCount]);

  if (!activeUri || failed) {
    return (
      <View style={[styles.fallbackBox, style as StyleProp<ViewStyle>, containerStyle]}>
        <Ionicons name={fallbackIconName} size={fallbackIconSize} color={fallbackIconColor} />
      </View>
    );
  }

  return (
    <View style={[styles.wrapper, style as StyleProp<ViewStyle>, containerStyle]}>
      <Image
        source={{ uri: activeUri, cache: "default" }}
        style={[StyleSheet.absoluteFill, styles.image]}
        resizeMode={resizeMode}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        onError={(e) => {
          if (retryCount < MAX_RETRIES) {
            const next = retryCount + 1;
            if (__DEV__) {
              console.warn(`[${componentName}] Retrying native image`, {
                url: optimized,
                attempt: next,
                error: e?.nativeEvent?.error,
              });
            }
            setTimeout(() => setRetryCount(next), 400 * next);
            return;
          }
          if (__DEV__) {
            console.warn(`[${componentName}] Native image failed after retries`, {
              url: optimized,
              error: e?.nativeEvent?.error,
            });
          }
          setLoading(false);
          setFailed(true);
        }}
        {...rest}
      />
      {loading ? (
        <View style={styles.loaderOverlay}>
          <ActivityIndicator size="small" color={COLORS.primary} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(241, 245, 249, 0.7)",
  },
  fallbackBox: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
    overflow: "hidden",
  },
});
