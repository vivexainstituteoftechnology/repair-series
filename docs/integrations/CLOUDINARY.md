# Integration — Cloudinary

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Two separate Cloudinary accounts/configs exist (`website/` + `chat-platform/`).

## 1. Main Platform Uploads
- **Server signed upload (`POST /api/partners/upload-media`):**
  - Accepts native `multipart/form-data` (XHR from Partner App) or JSON `dataUrl`/`base64`.
  - Validates magic bytes (`website/src/lib/storage/validate.ts`), optimizes via `sharp`, builds folder/public ID keys (`keys.ts`), and uploads via `cloudinary.ts`.
  - Upload kinds (`kinds.ts`): `kyc`, `profile-partner`, `booking-start`, `booking-complete`, `booking-pause-damaged`, `booking-pause-resume`, `settlement-proof`.
  - Also stores generated commercial invoice PDFs (`invoicePdf.ts`), served via `GET /api/invoices/file`.
- **Admin Panel direct uploads:** Uses `VITE_CLOUDINARY_CLOUD_NAME` + `VITE_CLOUDINARY_UPLOAD_PRESET` (`admin-panel/src/services/cloudinary.js`, `CatalogImageField.jsx`).
- **Next.js remotePatterns:** `res.cloudinary.com` allowed in `website/next.config.ts` and `user-app1/next.config.ts`.

## 2. Chat Platform Uploads
- Separate account configured via `CHAT_CLOUDINARY_CLOUD_NAME`, `CHAT_CLOUDINARY_API_KEY`, `CHAT_CLOUDINARY_API_SECRET`.
- Uploaded through `chat-platform/src/app/api/uploads/cloudinary/route.ts` for chat images and voice notes.
