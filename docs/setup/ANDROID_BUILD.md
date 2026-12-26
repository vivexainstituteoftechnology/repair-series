# Android & Mobile Build Guide

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Customer Mobile App (`user-app1/` — Capacitor 7)
Package ID: `com.repairseries.app` · Web output: `out/`

```bash
cd user-app1
npm run cap:build    # runs next build --webpack && cap sync
npm run cap:android  # opens android/ in Android Studio
npm run cap:ios      # opens ios/ in Xcode (macOS only)
```
Ensure `google-services.json` is placed in `user-app1/android/app/` (and copy present at `user-app1/google-services.json`), and `NEXT_PUBLIC_API_URL` points to production (`https://www.repairseries.in`).

## 2. Partner Mobile App (`partner-app/` — Expo 58 / EAS)
Package ID: `com.repairseries.partner` · Scheme: `repairseriespartner://`

Build profiles from `partner-app/eas.json`:
- **`development`:** Development client (`internal`).
- **`preview`:** Standalone Android **APK** (`internal`), preconfigured with `EXPO_PUBLIC_API_URL=https://www.repairseries.in` and `EXPO_PUBLIC_WEB_URL=https://www.repairseries.in`.
- **`production`:** Android **AAB** (`app-bundle`) and iOS release.

```bash
cd partner-app
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform android --profile production
```
> **Push Notification Note:** Android Expo Go does **not** issue remote FCM/Expo push tokens on SDK 53+. Always test real push notifications using an EAS `development` or `preview` build with `partner-app/google-services.json` present.
