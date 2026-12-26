# Environment Variables Reference (Keys Only)

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · **Zero secret values are included.** All names verified directly from source code and `.env.example` / `env.example` files.

## 1. `website/` (Customer Website + Backend API)
| Variable | Public/Secret | Purpose |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID`, `_MEASUREMENT_ID` | Public | Main Firebase Web SDK |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | Public | Web Push (FCM) VAPID key |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_WEB_API_KEY` | **Secret** | Firebase Admin SDK & REST fallback |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Public | Client Cloudinary config |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_PRESET` | **Secret** | Signed uploads & invoice PDFs |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | **Secret** | Payments, QR/links, refunds, webhook HMAC |
| `GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_SERVER_API_KEY` | **Secret** | Server Maps proxy routes |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_GEOCODING_API_KEY` | Public | Client maps |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | **Secret** | Invoice & partner OTP emails |
| `NOTIFY_INTERNAL_SECRET`, `NOTIFY_SECRET`, `CRON_SECRET` | **Secret** | Internal bearer auth (outbox/health) |
| `CHAT_API_URL`, `NEXT_PUBLIC_CHAT_API_URL`, `CHAT_INTEGRATION_SECRET`, `CHAT_SSO_SECRET` | Secret (URL public) | Isolated chat microservice bridge |
| `CORS_ALLOWED_ORIGINS` | Config | Extra allowed CORS origins |
| `NEXT_PUBLIC_SITE_URL`, `WEBSITE_PUBLIC_URL`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | Public | Canonical SEO URLs & Search Console |

## 2. `user-app1/` (Capacitor Customer App)
- Same `NEXT_PUBLIC_FIREBASE_*` keys as `website/`.
- `NEXT_PUBLIC_API_URL` — Backend origin (e.g. `https://www.repairseries.in`).
- `CAPACITOR_ALLOW_CLEARTEXT` (optional build flag, `"true"` only for LAN HTTP dev).

## 3. `partner-app/` (Expo Partner App)
| Variable | Purpose | Status in Local `.env` / Code |
|---|---|---|
| `EXPO_PUBLIC_API_URL` | Backend API base URL override | Present in `.env`, read by `config/env.ts` |
| `EXPO_PUBLIC_WEB_URL` | Web origin | Present in `.env`, **not read by `config/env.ts`** |
| `EXPO_PUBLIC_SUPPORT_PHONE`, `_SUPPORT_WHATSAPP`, `_SUPPORT_EMAIL` | Support contacts | Read by `config/env.ts` (missing from `.env`, falls back to hardcoded defaults) |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`, `EXPO_PUBLIC_GOOGLE_GEOCODING_API_KEY` | `GoogleMapPicker.tsx` | Missing from local `.env` |

## 4. `admin-panel/` (Vite SPA)
- `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID`, `_MEASUREMENT_ID`, `_VAPID_KEY`
- `VITE_WEBSITE_API_URL` (also checks `VITE_API_URL`, `VITE_WEBSITE_API_ORIGIN`, `VITE_WEBSITE_ORIGIN`)
- `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET`
- `VITE_GOOGLE_GEOCODING_API_KEY`
- `VITE_SOUND_NEW_BOOKING` (optional alert sound override)

## 5. `chat-platform/` (Isolated Microservice)
- `NEXT_PUBLIC_CHAT_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID`
- `CHAT_FIREBASE_PROJECT_ID`, `CHAT_FIREBASE_CLIENT_EMAIL`, `CHAT_FIREBASE_PRIVATE_KEY`
- `CHAT_INTEGRATION_SECRET` (**must match `website/.env`!**)
- `CHAT_CLOUDINARY_CLOUD_NAME`, `CHAT_CLOUDINARY_API_KEY`, `CHAT_CLOUDINARY_API_SECRET`
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_SERVER_API_KEY`
- `CHAT_ALLOWED_ORIGINS`
