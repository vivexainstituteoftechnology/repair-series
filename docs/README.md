# Repair Series — Technical Documentation Index

> **Documentation Version:** 1.0.0  
> **Last Updated:** 2026-12-24  
> **Source Repository:** `D:\repair-series`  
> **Scope:** Customer Website (`website/`), Customer Mobile App (`user-app1/`), Partner Mobile App (`partner-app/`), Admin Dashboard (`admin-panel/`), Isolated Chat Platform (`chat-platform/`), Firebase Firestore, and all 73 Next.js API routes (+ 9 sibling handlers).

This documentation suite reverse-engineers the complete **Repair Series** ecosystem directly from the actual source code, Firestore rules, API routes, package manifests, and deployment configs. Nothing is assumed, fabricated, or copied from stale plans. Where code diverges across apps or contains bugs/security gaps, the discrepancy is explicitly noted and tracked in [`BUGS_AND_ERRORS_REPORT.md`](./BUGS_AND_ERRORS_REPORT.md).

---

## Quick Navigation

### Core Documentation
| Document | Description |
|---|---|
| [PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md) | Business domain, user personas, products (Home Appliance Repair + Wall Panel), and key capabilities |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | High-level multi-app architecture, communication topology, data flow, and Mermaid diagrams |
| [TECH_STACK.md](./TECH_STACK.md) | Complete technology stack and exact package versions across all 5 apps |
| [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) | Annotated directory and key-file guide for every app and module |
| [CARPENTER_CATALOGUE_UPGRADE.md](./CARPENTER_CATALOGUE_UPGRADE.md) | Complete Carpenter services upgrade proposal, 12 subcategories, 137 variations, proposed prices (`PENDING_ADMIN_REVIEW`), Cloudinary URLs & spare parts |

### Applications
| Document | Description |
|---|---|
| [applications/CUSTOMER_WEBSITE.md](./applications/CUSTOMER_WEBSITE.md) | Next.js 16 Customer Website & API hub — every route, page, component, and SEO rewrite |
| [applications/CUSTOMER_APP.md](./applications/CUSTOMER_APP.md) | Capacitor 7 Customer App (`user-app1/`) — native bridges, diffs vs `website/`, sync guide |
| [applications/PARTNER_APP.md](./applications/PARTNER_APP.md) | Expo 58 / React Native 0.88 Partner App — complete 36-stage partner lifecycle |
| [applications/ADMIN_PANEL.md](./applications/ADMIN_PANEL.md) | Vite 8 + React 19 Admin Panel — all pages, CRUD capabilities, and RBAC matrix |

### Database & Security Rules
| Document | Description |
|---|---|
| [database/FIRESTORE_SCHEMA.md](./database/FIRESTORE_SCHEMA.md) | Complete collection/subcollection schemas for main Firebase project and `chat-platform` |
| [database/COLLECTION_RELATIONSHIPS.md](./database/COLLECTION_RELATIONSHIPS.md) | ER diagram, foreign keys, denormalized fields, and referential dependencies |
| [database/SECURITY_RULES.md](./database/SECURITY_RULES.md) | Analysis of both `website/firestore.rules` and `chat-platform/firestore.rules` |

### Backend Engines & APIs
| Document | Description |
|---|---|
| [backend/API_REFERENCE.md](./backend/API_REFERENCE.md) | Complete reference of all 73 `website/src/app/api/**` routes (+ `chat-platform` APIs) |
| [backend/AUTHENTICATION.md](./backend/AUTHENTICATION.md) | Customer phone/email auth, partner password/email-OTP auth, admin auth, SSO bridge |
| [backend/BOOKING_ENGINE.md](./backend/BOOKING_ENGINE.md) | Complete booking lifecycle, statuses, state transitions, hold policy, and call gate |
| [backend/SLOT_ENGINE.md](./backend/SLOT_ENGINE.md) | 8 AM–8 PM IST rolling 15-min slot engine, buffers, overlap math, and pseudocode |
| [backend/PARTNER_ASSIGNMENT.md](./backend/PARTNER_ASSIGNMENT.md) | Single- and multi-category partner matching, queue processor, distance/ranking |
| [backend/APPROVAL_WORKFLOW.md](./backend/APPROVAL_WORKFLOW.md) | Service replacement, spare-part quotes, rejections, visit-only closure, pause/resume |
| [backend/PAYMENT_AND_WALLET.md](./backend/PAYMENT_AND_WALLET.md) | v1/v2/v3 pricing formulas, Razorpay, cash, GST, commissions, wallet ledger, invoices |
| [backend/NOTIFICATION_SYSTEM.md](./backend/NOTIFICATION_SYSTEM.md) | FCM, Expo Push, Web Push, inbox docs, outbox retry policy, email invoices |

### Third-Party Integrations
| Document | Description |
|---|---|
| [integrations/FIREBASE.md](./integrations/FIREBASE.md) | Main + isolated chat Firebase projects, Admin SDK, Auth, Firestore, Messaging |
| [integrations/CLOUDINARY.md](./integrations/CLOUDINARY.md) | Upload kinds, validation, public ID keys, signed uploads, invoice PDF storage |
| [integrations/RAZORPAY.md](./integrations/RAZORPAY.md) | Orders, payment links, QR codes, HMAC verification, webhooks, refunds |
| [integrations/GOOGLE_MAPS.md](./integrations/GOOGLE_MAPS.md) | Places Autocomplete, Geocoding, Distance Matrix + Haversine fallback |
| [integrations/THIRD_PARTY_SERVICES.md](./integrations/THIRD_PARTY_SERVICES.md) | Resend email, Expo Push service, Vercel hosting, external chat bridge |

### Setup & Deployment
| Document | Description |
|---|---|
| [setup/LOCAL_DEVELOPMENT.md](./setup/LOCAL_DEVELOPMENT.md) | Prerequisites, installation, running all 5 apps locally |
| [setup/ENVIRONMENT_VARIABLES.md](./setup/ENVIRONMENT_VARIABLES.md) | Exhaustive key-only reference across all 5 apps (zero secrets exposed) |
| [setup/ANDROID_BUILD.md](./setup/ANDROID_BUILD.md) | Capacitor Android build (`user-app1`) and Expo/EAS build (`partner-app`) |
| [setup/DEPLOYMENT.md](./setup/DEPLOYMENT.md) | Vercel monorepo routing (`vercel.json`), chat microservice, Firebase rules/functions |

### Design & Operations
| Document | Description |
|---|---|
| [design/DESIGN_SYSTEM.md](./design/DESIGN_SYSTEM.md) | Brand tokens, typography (`Open Sans`), spacing, radii, shadows, responsive rules |
| [design/UI_COMPONENTS.md](./design/UI_COMPONENTS.md) | Reusable components catalog across all four primary apps |
| [operations/TESTING_GUIDE.md](./operations/TESTING_GUIDE.md) | All existing test suites, TypeScript checks, build commands, and manual QA matrix |
| [operations/SECURITY_AUDIT.md](./operations/SECURITY_AUDIT.md) | Consolidated auth, rules, payment, upload, privacy, and rate-limiting audit |
| [operations/MAINTENANCE_GUIDE.md](./operations/MAINTENANCE_GUIDE.md) | Syncing `website`/`user-app1`, schema evolution, invoice/finance safety, incident playbooks |

### Critical Standalone Deliverables
| Document | Description |
|---|---|
| [**BUGS_AND_ERRORS_REPORT.md**](./BUGS_AND_ERRORS_REPORT.md) | Verification status of all 30 reported issues + newly discovered critical bugs & tech debt |
| [**REBUILD_GUIDE.md**](./REBUILD_GUIDE.md) | Step-by-step blueprint for another AI developer to rebuild Repair Series from scratch |

---

## Recommended Reading Order for a New AI Developer

1. Start with [PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md) and [ARCHITECTURE.md](./ARCHITECTURE.md).
2. Read [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) and [database/FIRESTORE_SCHEMA.md](./database/FIRESTORE_SCHEMA.md).
3. Study the core domain engines in [backend/BOOKING_ENGINE.md](./backend/BOOKING_ENGINE.md), [backend/SLOT_ENGINE.md](./backend/SLOT_ENGINE.md), and [backend/PAYMENT_AND_WALLET.md](./backend/PAYMENT_AND_WALLET.md).
4. Review [backend/API_REFERENCE.md](./backend/API_REFERENCE.md) alongside [BUGS_AND_ERRORS_REPORT.md](./BUGS_AND_ERRORS_REPORT.md) before modifying any live flow.
5. Follow [REBUILD_GUIDE.md](./REBUILD_GUIDE.md) if reconstructing or refactoring subsystems from scratch.
