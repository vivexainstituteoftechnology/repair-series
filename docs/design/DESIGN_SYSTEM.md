# Design System — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24 · Verified from `website/src/app/globals.css` and `partner-app/src/config/theme.ts`.

## 1. Brand Color Palette

| Token | Web (`globals.css`) | Partner App (`theme.ts`) | Usage |
|---|---|---|---|
| **Primary (Brand Copper)** | `#C86A37` (`21 57% 50%`) | `#C45508` (Dark: `#9A4206`, Soft: `#E08A4C`, Light: `#FDE7DD`) | CTAs, active tabs, brand highlights |
| **Secondary / Midnight** | `#0A0F1C` (`223 47% 7%`) | `#7E1926` (Burgundy accent) / `#0F172A` (Dark card) | Headers, dark mode surface, contrast text |
| **Background** | `#FFFFFF` (Mobile shell: `#F8F6F4`) | `#F8F6F4` (Secondary: `#F1ECE7`) | Page canvas |
| **Surface / Card** | `#FFFFFF` (Dark: `219 39% 14%`) | `#FFFFFF` (Secondary: `#FAF8F6`) | Elevated cards, sheets, modals |
| **Text** | `#1E293B` (Muted: `#64748B`) | `#0F172A` / `#64748B` / `#94A3B8` | Body, captions, hints |
| **Semantic Success** | Emerald (`#059669` / `#DCFCE7` quote button) | `#10B981` (Light: `#ECFDF5`, Dark: `#047857`) | Paid, approved, Send New Quote highlight |
| **Semantic Warning** | Amber | `#F59E0B` (Light: `#FFFBEB`, Dark: `#B45309`) | Pending approval, pause requests |
| **Semantic Danger** | Red (`0 84.2% 60.2%`) | `#EF4444` (Light: `#FEF2F2`, Dark: `#B91C1C`) | Cancelled, rejected, Visit-Only slider, overdue 48h+ |
| **Border** | `214 32% 91%` | `#E2E8F0` (Light: `#F1F5F9`) | Crisp card dividers |

## 2. Typography, Spacing & Radius
- **Font Family:** `Open Sans` (Google Font loaded via `next/font/google` on Web/App; system default on React Native).
- **Web Radius:** Base `--radius: 0.75rem` (`12px`); `sm: 7.2px`, `md: 9.6px`, `xl: 16.8px`, `2xl: 21.6px`, modals `28px`.
- **Partner App Spacing:** `xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `xxl: 24`, `xxxl: 32`.
- **Partner App Radius:** `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `full: 9999`.
- **Partner App Typography:** `h1: 26/800`, `h2: 20/700`, `h3: 17/700`, `body: 14/400`, `bodyBold: 14/600`, `caption: 12/500`, `small: 11/500`.

## 3. Responsive & Mobile Patterns
- Web/App shell uses `overflow-x: clip` and `scrollbar-gutter: stable` to prevent layout shift.
- Sticky mobile headers use `passive: true` scroll listeners + `requestAnimationFrame` + GPU `translate3d` / `will-change-transform` for zero lag.
- Bottom bars, modals, and docks respect `env(safe-area-inset-bottom)` and `env(safe-area-inset-top)`.
- Long rejection notes use `overflow: hidden` + `flexShrink: 1` (RN) or `min-w-0` + `break-words` (Web).
- `JobDetailScreen` switches rejected-quote controls between stacked column (`screenWidth < 430`) and side-by-side row (`screenWidth >= 430`).
