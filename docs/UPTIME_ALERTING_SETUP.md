# Repair Series — Uptime Monitoring & Alerting Setup

This guide configures instant phone, SMS, email, and push alerts if the Repair Series website, central API, or Firebase Admin / Firestore connection goes down.

## Health Endpoints

| Endpoint | Auth | Purpose | Expected Response |
|---|---|---|---|
| `GET /api/health` | Public | Lightweight liveness check (no Firestore cost) | `200 OK` `{ "ok": true, "service": "repair-series-web-api" }` |
| `GET /api/health/firebase-admin` | Bearer `CRON_SECRET` or `NOTIFY_INTERNAL_SECRET` | Deep readiness probe (verifies Admin SDK + Firestore latency with 6s timeout) | `200 OK` `{ "ok": true, "latencyMs": ... }` (`503` on failure) |

---

## Option A: Better Stack (Recommended — Free Tier + Phone/SMS)
1. Sign up at https://betterstack.com/uptime and create two monitors:
   - **Public Liveness:**
     - URL: `https://www.repairseries.in/api/health`
     - Check frequency: every **1 minute**
     - Expected status: `200`
     - Keyword check: `"ok":true`
   - **Deep Firestore Readiness:**
     - URL: `https://www.repairseries.in/api/health/firebase-admin`
     - Check frequency: every **5 minutes**
     - Request Header: `Authorization: Bearer <CRON_SECRET>`
     - Expected status: `200`
2. Enable **Call / SMS / Push** escalation under **On-call & Escalation policies** after **2 consecutive failures**.

## Option B: UptimeRobot
```json
{
  "friendly_name": "Repair Series API Liveness",
  "url": "https://www.repairseries.in/api/health",
  "type": 2,
  "keyword_value": "\"ok\":true",
  "interval": 60,
  "alert_contacts": ["sms-oncall", "email-ops"]
}
```
For the deep probe, use HTTP monitor type `1` with custom header:
`Authorization: Bearer <CRON_SECRET>`

## Option C: Cronitor / Slack / PagerDuty Webhook
Configure a webhook integration pointing to your Slack/Discord/PagerDuty URL to receive structured incident payloads containing the failing endpoint, HTTP status, and latency.

## Error Telemetry Endpoint
Client React Error Boundaries and API failures automatically report sanitized JSON payloads to:
- `POST /api/telemetry/error` → persisted into Firestore `errorLogs` collection.
- `GET /api/telemetry/error?limit=40` (Admin Bearer Token) → inspect recent frontend & API errors directly.

## Feature Flag Kill-Switches
If a monitor alerts on a specific subsystem (e.g., Wall Panel, Chat, Promo Banners), toggle it off immediately without redeploying via **Admin Panel → Platform Settings → Feature Flags** (`settings/featureFlags`).
