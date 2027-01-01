import type { CapacitorConfig } from "@capacitor/cli";

const LIVE_URL = (process.env.CAPACITOR_SERVER_URL || "https://www.repairseries.in").replace(/\/+$/, "");

const config: CapacitorConfig = {
  appId: "com.repairseries.user",
  appName: "Repair Series",
  webDir: "out",
  server: {
    url: LIVE_URL,
    errorPath: "/offline.html",
    androidScheme: "https",
    cleartext: process.env.CAPACITOR_ALLOW_CLEARTEXT === "true",
    allowNavigation: [
      "www.repairseries.in",
      "*.repairseries.in",
      "identitytoolkit.googleapis.com",
      "*.firebaseapp.com",
      "*.googleapis.com",
      "*.gstatic.com",
      "www.google.com",
      "www.recaptcha.net",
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
      launchShowDuration: 0,
      launchAutoHide: false,
      backgroundColor: "#C45508",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: "LIGHT" as const,
      backgroundColor: "#FFFFFF",
    },
    Keyboard: {
      resize: "body" as const,
      style: "DARK" as const,
      resizeOnFullScreen: true,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
