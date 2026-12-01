"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

const CHAT_FIREBASE_APP_NAME = "repair-series-chat-client";

export function hasChatClientConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CHAT_FIREBASE_API_KEY?.trim() &&
      process.env.NEXT_PUBLIC_CHAT_FIREBASE_AUTH_DOMAIN?.trim() &&
      process.env.NEXT_PUBLIC_CHAT_FIREBASE_PROJECT_ID?.trim() &&
      process.env.NEXT_PUBLIC_CHAT_FIREBASE_APP_ID?.trim(),
  );
}

export function getChatClientApp(): FirebaseApp | null {
  if (!hasChatClientConfig()) return null;
  const existing = getApps().find((a) => a.name === CHAT_FIREBASE_APP_NAME);
  if (existing) return existing;

  return initializeApp(
    {
      apiKey: process.env.NEXT_PUBLIC_CHAT_FIREBASE_API_KEY!.trim(),
      authDomain: process.env.NEXT_PUBLIC_CHAT_FIREBASE_AUTH_DOMAIN!.trim(),
      projectId: process.env.NEXT_PUBLIC_CHAT_FIREBASE_PROJECT_ID!.trim(),
      storageBucket: process.env.NEXT_PUBLIC_CHAT_FIREBASE_STORAGE_BUCKET?.trim(),
      messagingSenderId: process.env.NEXT_PUBLIC_CHAT_FIREBASE_MESSAGING_SENDER_ID?.trim(),
      appId: process.env.NEXT_PUBLIC_CHAT_FIREBASE_APP_ID!.trim(),
    },
    CHAT_FIREBASE_APP_NAME,
  );
}

export function getChatClientAuth(): Auth | null {
  const app = getChatClientApp();
  return app ? getAuth(app) : null;
}

export function getChatClientDb(): Firestore | null {
  const app = getChatClientApp();
  return app ? getFirestore(app) : null;
}
