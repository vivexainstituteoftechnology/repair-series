# Local Development Guide — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Prerequisites
- **Node.js** 20+ (verified working on Node 26.15.1) & npm
- **Windows note:** If PowerShell execution policy blocks `npm`/`npx`, use `npm.cmd` and `npx.cmd`.
- **Android Studio + JDK 17+** (for Capacitor & Expo native Android builds)
- **Firebase CLI** (optional, for deploying `firestore.rules` and `chat-platform/functions`)

## 2. Running Each Application Locally

```bash
# 1. Website + Central Backend API (port 3000)
cd website
npm install
npm run dev          # uses next dev --webpack (or npm run dev:turbo)

# 2. Admin Panel (Vite default port 5173)
cd admin-panel
npm install
npm run dev

# 3. Customer App (Next.js static-export dev server)
cd user-app1
npm install
npm run dev

# 4. Partner App (Expo SDK 58)
cd partner-app
npm install
npx expo start       # auto-detects Metro LAN IP on port 3000 for backend API

# 5. Isolated Chat Platform (port 3100)
cd chat-platform
npm install
npm run dev
```

## 3. Important Local Tips
- **Phone OTP testing:** `website/next.config.ts` allows `127.0.0.1` and LAN IPs in `allowedDevOrigins` for real Firebase SMS OTP testing.
- **API URL in `partner-app`:** In dev mode, `config/env.ts` auto-detects Metro's LAN IP on port `3000` (or `10.0.2.2:3000` on Android emulator). You can also override it at runtime in **App Settings** (stored in `AsyncStorage` key `rs_partner_api_base_url`).
- **Two `.git` directories:** Note `website/` has its own nested `.git/` repository inside `D:\repair-series`. Check both repos' `git status` before committing!
- **Copy env files safely:** Copy `env.example` / `.env.example` to `.env` / `.env.local` in each app and fill in keys listed in [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md).
