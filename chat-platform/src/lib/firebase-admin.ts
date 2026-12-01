import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let chatAdminApp: App | null = null;

function readPrivateKey(): string {
  const raw = process.env.CHAT_FIREBASE_PRIVATE_KEY || "";
  return raw.replace(/\\n/g, "\n").trim();
}

export function hasChatAdminConfig(): boolean {
  return Boolean(
    process.env.CHAT_FIREBASE_PROJECT_ID?.trim() &&
      process.env.CHAT_FIREBASE_CLIENT_EMAIL?.trim() &&
      readPrivateKey(),
  );
}

export function getChatAdminApp(): App {
  if (chatAdminApp) return chatAdminApp;
  const existing = getApps().find((a) => a.name === "chat-platform-admin");
  if (existing) {
    chatAdminApp = existing;
    return existing;
  }

  const projectId = process.env.CHAT_FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.CHAT_FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = readPrivateKey();

  if (!projectId || !clientEmail || !privateKey) {
    throw Object.assign(
      new Error(
        "Chat Firebase Admin credentials are not configured (CHAT_FIREBASE_PROJECT_ID / CLIENT_EMAIL / PRIVATE_KEY).",
      ),
      { status: 503, code: "CHAT_NOT_CONFIGURED" },
    );
  }

  chatAdminApp = initializeApp(
    {
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
      projectId,
    },
    "chat-platform-admin",
  );

  return chatAdminApp;
}

export function getChatAdminAuth(): Auth {
  return getAuth(getChatAdminApp());
}

export function getChatAdminDb(): Firestore {
  return getFirestore(getChatAdminApp());
}
