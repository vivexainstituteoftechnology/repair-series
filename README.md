# Repair Series

Doorstep home-appliance repair, cleaning, and Wall Panel service marketplace spanning four primary applications plus an isolated real-time chat microservice.

## Repository Layout

| Directory | Description |
|---|---|
| [`website/`](./website) | Customer Website (Next.js 16 SSR) **and central backend API server** (73 routes + 9 handlers) |
| [`user-app1/`](./user-app1) | Customer Mobile App (Next.js static export + Capacitor 7 Android/iOS) |
| [`partner-app/`](./partner-app) | Partner / Technician Mobile App (Expo 58 + React Native 0.88) |
| [`admin-panel/`](./admin-panel) | Operations Admin Dashboard (Vite 8 + React 19 SPA, served at `/admin`) |
| [`chat-platform/`](./chat-platform) | Isolated real-time messaging & support microservice (Next.js 16 + Firebase Functions) |
| [`docs/`](./docs) | **Complete reverse-engineered technical documentation suite** |

## Documentation

Start here: [**docs/README.md**](./docs/README.md)

Key standalone guides:
- [Project Overview](./docs/PROJECT_OVERVIEW.md) & [System Architecture](./docs/ARCHITECTURE.md)
- [Complete API Reference (73+12 routes)](./docs/backend/API_REFERENCE.md)
- [Firestore Schema](./docs/database/FIRESTORE_SCHEMA.md) & [Security Rules](./docs/database/SECURITY_RULES.md)
- [Booking Engine & Lifecycle](./docs/backend/BOOKING_ENGINE.md) & [Slot Engine](./docs/backend/SLOT_ENGINE.md)
- [Payments, Pricing Formulas, Wallet & Invoices](./docs/backend/PAYMENT_AND_WALLET.md)
- [Environment Variables](./docs/setup/ENVIRONMENT_VARIABLES.md) & [Local Development](./docs/setup/LOCAL_DEVELOPMENT.md)
- [**Bugs, Errors & Technical Debt Report**](./docs/BUGS_AND_ERRORS_REPORT.md)
- [**AI Rebuild Guide**](./docs/REBUILD_GUIDE.md)

## Quick Commands

```bash
# Website + API (port 3000)
cd website && npm install && npm run dev

# Run backend unit tests
cd website && npm test

# Admin Panel (Vite)
cd admin-panel && npm install && npm run dev

# Partner App (Expo)
cd partner-app && npm install && npx expo start

# Customer App (Capacitor build)
cd user-app1 && npm install && npm run cap:build

# Isolated Chat Platform (port 3100)
cd chat-platform && npm install && npm run dev
```

*Documentation Version 1.0.0 · Last Updated 2026-12-24.*
