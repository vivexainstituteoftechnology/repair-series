import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.repairseries.app",
  appName: "RepairSeries",
  webDir: "out",
  server: {
    androidScheme: "https",
    cleartext: process.env.CAPACITOR_ALLOW_CLEARTEXT === "true",
    allowNavigation: [
      "www.repairseries.in",
      "*.repairseries.in",
      "identitytoolkit.googleapis.com",
      "*.firebaseapp.com",
      "*.googleapis.com",
      "api.razorpay.com",
      "checkout.razorpay.com",
      "images.unsplash.com",
      "res.cloudinary.com",
    ],
  },
  plugins: {
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ["phone"],
    },
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: "#C45508",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK" as any,
      backgroundColor: "#FFFFFF",
    },
    Keyboard: {
      resize: "body" as any,
      style: "DARK" as any,
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
