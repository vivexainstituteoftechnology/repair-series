import { initializeApp, getApps, getApp } from "firebase/app";
import * as firebaseAuth from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { FIREBASE_CONFIG } from "../config/env";

const app = !getApps().length ? initializeApp(FIREBASE_CONFIG) : getApp();

const getRnPersistence = (
  firebaseAuth as unknown as {
    getReactNativePersistence?: (storage: typeof AsyncStorage) => firebaseAuth.Persistence;
  }
).getReactNativePersistence;

let authInstance: firebaseAuth.Auth;
try {
  // Use AsyncStorage persistence for native React Native sessions without deep non-exported imports
  if (Platform.OS !== "web" && typeof getRnPersistence === "function") {
    authInstance = firebaseAuth.initializeAuth(app, {
      persistence: getRnPersistence(AsyncStorage),
    });
  } else {
    authInstance = firebaseAuth.getAuth(app);
  }
} catch {
  authInstance = firebaseAuth.getAuth(app);
}

export const firebaseApp = app;
export const auth = authInstance;
export const db = getFirestore(app);
