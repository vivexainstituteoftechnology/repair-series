# Deployment Guide — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Main Platform (`website/` + `admin-panel/` on Vercel)
Root [vercel.json](file:///D:/repair-series/vercel.json) defines two Vercel services:
- **`website`** (`root: "website"`, `framework: "nextjs"`) — serves `/(.*)` and all 73 `/api/**` routes.
- **`admin-panel`** (`root: "admin-panel"`, `framework: "vite"`) — serves `/admin` and `/admin/(.*)` with `WEBSITE_URL` bound to the `website` service.

**Checklist before production deploy:**
1. Set all secret keys in Vercel Project Settings (especially `RAZORPAY_*`, `FIREBASE_*`, `CLOUDINARY_*`, `GOOGLE_MAPS_*`, `RESEND_*`, `NOTIFY_INTERNAL_SECRET`, `CHAT_INTEGRATION_SECRET`).
2. Verify `GET /api/health/firebase-admin` with `Authorization: Bearer <NOTIFY_INTERNAL_SECRET>` returns `ok: true`.
3. Configure Razorpay webhook pointing to `https://www.repairseries.in/api/payments/razorpay/webhook`.
4. Ensure Firestore document `settings/scheduling` has `workingHours.endHour: 20` (8 PM IST) so live config matches the updated code default.

## 2. Firestore Rules & Cloud Functions
```bash
# Main Firebase project (repair-series)
cd website
firebase deploy --only firestore:rules

# Isolated chat Firebase project
cd chat-platform
firebase deploy --only firestore:rules,firestore:indexes,functions
```

## 3. Isolated Chat Microservice (`chat-platform/`)
Deploy separately as its own Vercel project with `CHAT_INTEGRATION_SECRET` matching `website/` and `CHAT_ALLOWED_ORIGINS` listing all permitted origins (`website`, `admin-panel`, etc.).

## 4. Mobile App Releases
- `user-app1/`: Rebuild static export → `cap sync` → sign AAB in Android Studio → upload to Play Console.
- `partner-app/`: Run `eas build --platform android --profile production` (or `preview` for internal APK).
