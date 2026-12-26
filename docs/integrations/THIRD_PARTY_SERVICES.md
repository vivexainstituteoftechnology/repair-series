# Other Third-Party Services — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

| Service | Usage | Config Keys | Failure Handling |
|---|---|---|---|
| **Resend** | Invoice PDF emails (`invoices/generate`, `invoices/resend-email`) and partner login email OTPs (`partners/auth/send-otp`) | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Tracks `emailStatus` on `invoices/{id}`; admin can resend if not `"sent"` |
| **Expo Push Service** | Partner mobile notifications (`https://exp.host/--/api/v2/push/send`) | No key required for basic send | Chunks of 100; prunes `DeviceNotRegistered` tokens automatically |
| **Vercel** | Hosting for `website/`, `admin-panel/`, and separate `chat-platform/` | `vercel.json` | Multi-service rewrite routing `/admin` → Vite SPA, `/*` → Next.js |
| **Expo EAS** | Building/distributing `partner-app/` Android APK/AAB & iOS IPA | `partner-app/eas.json`, `projectId` in `app.json` | Internal `preview` APK & `production` AAB profiles |
| **External Chat Bridge (`chat-platform/`)** | Isolated Next.js + Firebase microservice | `CHAT_API_URL`, `CHAT_INTEGRATION_SECRET` | 5 s abort timeout on booking assignment sync |
