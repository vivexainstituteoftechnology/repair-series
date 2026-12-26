# Integration — Firebase

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Two isolated Firebase projects are used.

## 1. Main Project (`repair-series`)
- **Services:** Authentication (Phone OTP, Email/Password, Custom Tokens), Cloud Firestore, Cloud Messaging (Web Push, Android FCM, iOS APNs).
- **Client SDKs:** `website` (`12.14.0`), `user-app1` (`12.14.0`), `admin-panel` (`12.12.0`), `partner-app` (`11.0.0` — hardcoded client config in `partner-app/src/config/env.ts`).
- **Admin SDK:** Used only in `website/` (`firebase-admin 14.2.0`), initialized from `FIREBASE_SERVICE_ACCOUNT_JSON` **or** `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`.
- **Fallback Verification:** If Admin SDK credentials fail transiently in `requireApiCaller`, `verifyIdTokenWithApiKey` falls back to Firebase Identity Toolkit REST API.
- **Health Check:** `GET /api/health/firebase-admin` (requires internal bearer secret) runs `probeAdminFirestore`.
- **Config files:** `website/firestore.rules`, `website/public/firebase-messaging-sw.js`, `website/google-services.json`, `user-app1/google-services.json`, `partner-app/google-services.json`.

## 2. Isolated Chat Project (`chat-platform`)
- Separate credentials (`NEXT_PUBLIC_CHAT_FIREBASE_*`, `CHAT_FIREBASE_*`), separate `firestore.rules`, separate `firestore.indexes.json`, and separate Cloud Functions (`chat-platform/functions/src/index.ts`).
- Cloud Functions require Firebase Blaze plan for external messaging/FCM.
