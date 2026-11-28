import { FirebaseApp, getApps, initializeApp } from "firebase/app";

type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
};

const DEFAULT_FIREBASE_CONFIG: FirebaseWebConfig = {
  apiKey: "AIzaSyBiSu-xHo8EcAFHE_Y321AbpRz08-5wyzQ",
  authDomain: "repair-series.firebaseapp.com",
  projectId: "repair-series",
  storageBucket: "repair-series.firebasestorage.app",
  messagingSenderId: "180059659434",
  appId: "1:180059659434:web:a03f46d8ce9ad56dc404d3",
  measurementId: "G-49R5V1V8X5",
};

function getFirebaseWebConfig(): FirebaseWebConfig | null {
  /**
   * Static env references with hardcoded production fallbacks for native mobile packaging.
   */
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId;
  const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || DEFAULT_FIREBASE_CONFIG.storageBucket;
  const messagingSenderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || DEFAULT_FIREBASE_CONFIG.messagingSenderId;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId;
  const measurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || DEFAULT_FIREBASE_CONFIG.measurementId;

  if (!apiKey || !projectId) {
    return DEFAULT_FIREBASE_CONFIG;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    measurementId,
  };
}

export function hasFirebaseWebConfig(): boolean {
  return getFirebaseWebConfig() !== null;
}

let cachedApp: FirebaseApp | null = null;

/**
 * Lazy Firebase init.
 * Returns null when NEXT_PUBLIC_FIREBASE_* env vars are missing so pages can
 * render a friendly setup message instead of crashing (including during `next build`).
 */
export function getFirebaseApp() {
  if (cachedApp) return cachedApp;
  const existing = getApps()[0];
  if (existing) {
    cachedApp = existing;
    return cachedApp;
  }

  const cfg = getFirebaseWebConfig();
  if (!cfg) {
    return null;
  }

  cachedApp = initializeApp(cfg);
  return cachedApp;
}

