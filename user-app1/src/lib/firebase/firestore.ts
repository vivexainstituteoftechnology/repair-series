import {
  Firestore,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from "firebase/firestore";
import { getFirebaseApp } from "@/lib/firebase/client";

let cachedDb: Firestore | null = null;

export function getDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  const app = getFirebaseApp();
  if (!app) return null;

  try {
    // In Capacitor Android/iOS WebView, Firestore WebChannel streaming connections
    // can hang or fail silently. experimentalForceLongPolling forces standard HTTP
    // requests that complete instantly, and memoryLocalCache avoids Android WebView
    // IndexedDB locking bugs.
    cachedDb = initializeFirestore(app, {
      experimentalForceLongPolling: true,
      localCache: memoryLocalCache(),
    });
  } catch {
    cachedDb = getFirestore(app);
  }
  return cachedDb;
}

