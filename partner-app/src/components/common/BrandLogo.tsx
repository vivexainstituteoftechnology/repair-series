import React, { useState } from "react";
import { Image, View, StyleSheet, StyleProp, ImageStyle, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { usePartnerBrandLogo } from "../../hooks/useBrandLogo";
import { COLORS } from "../../config/theme";

type Props = {
  size?: number;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
};

export const BrandLogo: React.FC<Props> = ({ size = 56, style, imageStyle }) => {
  const remoteUrl = usePartnerBrandLogo(size >= 120 ? 256 : 128);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (remoteUrl && failedUrl !== remoteUrl) {
    return (
      <View style={[styles.wrap, { width: size, height: size, borderRadius: Math.round(size * 0.28) }, style]}>
        <Image
          source={{ uri: remoteUrl }}
          style={[{ width: size - 10, height: size - 10, borderRadius: Math.round(size * 0.2) }, imageStyle]}
          resizeMode="contain"
          onError={() => setFailedUrl(remoteUrl)}
        />
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: Math.round(size * 0.28) }, style]}>
      <Ionicons name="construct" size={Math.round(size * 0.5)} color={COLORS.primary} />
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
});
