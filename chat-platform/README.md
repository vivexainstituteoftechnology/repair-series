# Repair Series — Independent Chat & Support Platform

Dedicated, isolated messaging and customer/partner support microservice for Repair Series (`website`, `user-app1`, `partner-app`, `admin-panel`).

## Isolation Guarantees
- **Separate Firebase Project** (`CHAT_FIREBASE_*` & `NEXT_PUBLIC_CHAT_FIREBASE_*`)
- **Separate Firestore Database & Strict Security Rules** (`firestore.rules`)
- **Separate Cloudinary Account** (`CHAT_CLOUDINARY_*`) for chat images & voice recordings
- **Separate Firebase Cloud Functions** (`functions/`) for push notifications & presence cleanup
- **Separate Vercel Deployment** (`npm run build`, default dev port `3100`)

## Setup & Deployment
1. Create a new Firebase project dedicated exclusively to Chat & Support and deploy `firestore.rules`, `firestore.indexes.json`, and `functions/`.
2. Create a dedicated Cloudinary account / cloud for chat attachments.
3. Generate a strong random `CHAT_INTEGRATION_SECRET` and set the **exact same secret** on:
   - `chat-platform` (`CHAT_INTEGRATION_SECRET`)
   - `website` (`CHAT_INTEGRATION_SECRET`, `CHAT_API_URL`, `NEXT_PUBLIC_CHAT_API_URL`)
   - `user-app1` (`NEXT_PUBLIC_CHAT_API_URL`)
   - `partner-app` (`EXPO_PUBLIC_CHAT_API_URL`)
   - `admin-panel` (`VITE_CHAT_API_URL`)
4. Install dependencies and run:
   - `npm install`
   - `npm run dev`
   - `npm run build`
