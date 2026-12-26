# Integration — Google Maps Platform

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Server Proxy APIs (`website/src/app/api/maps/*`)
All three endpoints are public, rate-limited (`60 req / 60 s` per IP), and protect server API keys (`GOOGLE_MAPS_SERVER_API_KEY` / `GOOGLE_MAPS_API_KEY`):
- `GET /api/maps/autocomplete?q=...` — Google Places Autocomplete (restricted to India), falls back to Google Geocoding.
- `GET /api/maps/geocode` (`GET`/`POST`) — Place Details / forward & reverse geocoding (`lat`, `lng`, `street`, `area`, `city`, `state`, `pincode`, `fullAddress`).
- `GET /api/maps/distance` — Google Distance Matrix (4 s timeout), cached in memory rounded to 3 decimal places; falls back to **1.3× Haversine distance at 25 km/h**.

## 2. Client Integrations
- `website/` & `user-app1/`: `map-pin-picker.tsx`, checkout GPS reverse-geocoding, `live-partner-tracking.tsx` (uses `/api/bookings/tracking`).
- `admin-panel/`: `geocode.js` uses `VITE_GOOGLE_GEOCODING_API_KEY` for booking coordinate backfill.
- `partner-app/`: `GoogleMapPicker.tsx` references `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` and `EXPO_PUBLIC_GOOGLE_GEOCODING_API_KEY` (not yet set in local `.env`); turn-by-turn navigation launches native Maps via `Linking.openURL` (`maps://`, `google.navigation:`, web fallback).
- `chat-platform/`: Shares location messages using `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and `GOOGLE_MAPS_SERVER_API_KEY`.
