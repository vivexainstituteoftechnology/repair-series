# Reusable UI Components Catalog — Repair Series

> **Version:** 1.0.0 · **Last Updated:** 2026-12-24

## 1. Web & Customer App (`website/src/components/` & `user-app1/src/components/`)
| Component | Path | Responsibility |
|---|---|---|
| `FloatingCartBar` | `home/floating-cart-bar.tsx` | Single global add-to-cart success toast + bottom cart bar (mounted once in `layout.tsx`). |
| `CartDrawer` | `cart/cart-drawer.tsx` | Slide-over cart summary, quantity controls, coupon box, `Platform & Convenience Fee`. |
| `ServiceDetailModal` | `services/service-detail-modal.tsx` | Service details, variation horizontal scroller (always resets to start), reviews, process steps, sticky action bar. |
| `AddToCartButton` | `services/add-to-cart-button.tsx` | Unified Add / `− qty +` button across cards, modals, search, sliders. |
| `DynamicBannerSlide` | `banners/dynamic-banner-slide.tsx` | Responsive banner slide with safe text wrapping. |
| `DynamicHomeSections` | `home/dynamic-home-sections.tsx` | Renders Admin-configured `homeSections` blocks. |
| `BookingExtrasApproval` | `booking-extras-approval.tsx` | Original vs Requested replacement/variation/spare-part approval card. |
| `BookingPauseApproval` | `booking-pause-approval.tsx` | Pause request photo + return slot approve/reject card. |
| `BookingStartFallbackApproval` | `booking-start-fallback-approval.tsx` | Option A OTP fallback explicit customer confirmation card. |
| `BookingPaymentRequestBanner` | `booking-payment-request.tsx` | Online Razorpay payment prompt banner. |
| `BookingChatLauncher` | `chat/booking-chat-launcher.tsx` | SSO token launcher embedding `chat-platform`. |
| `LivePartnerTracking` | `live-partner-tracking.tsx` | Polls `/api/bookings/tracking` and displays ETA. |
| `MapPinPicker` | `map-pin-picker.tsx` | Interactive pin selector for checkout/addresses. |
| `Skeleton` / `SkeletonText` | `ui/skeleton.tsx` | Standardized loading placeholders. |

## 2. Partner App (`partner-app/src/components/`)
| Component | Path | Responsibility |
|---|---|---|
| `SlideToAction` | `common/SlideToAction.tsx` | PanResponder swipe-to-confirm control (prevents accidental job start/complete/visit-only close). |
| `BookingCard` | `booking/BookingCard.tsx` | Job card with status badge, amount/payout, distance, navigate/accept/decline actions. |
| `CancelBookingModal` | `booking/CancelBookingModal.tsx` | 2-step reason selector + `"Other"` text + confirmation popup. |
| `StartJobPhotoModal` | `booking/StartJobPhotoModal.tsx` | Mandatory live camera capture before job start OTP. |
| `OtpInputModal` | `booking/OtpInputModal.tsx` | 4-digit OTP entry + resend cooldown + `"OTP nahi mila?"` fallback (Option A & B). |
| `ServiceAndSparePartsModal` | `booking/ServiceAndSparePartsModal.tsx` | Category-locked replacement & spare-part picker + variation detail modal. |
| `PauseJobModal` / `ResumeJobModal` | `booking/` | Damaged-part photo + free slot picker for pause/resume visits. |
| `CompleteJobPhotosModal` | `booking/CompleteJobPhotosModal.tsx` | Mandatory live camera capture (1–8 completion photos). |
| `PaymentCollectionModal` | `booking/PaymentCollectionModal.tsx` | Cash, UPI link, and Razorpay QR payment collection modal. |
| `IncomingJobAlertModal` | `dashboard/IncomingJobAlertModal.tsx` | Full-screen ringing offer modal with accept/decline. |
| `GoogleMapPicker` | `common/GoogleMapPicker.tsx` | Location pin selector for KYC/hubs. |
| `DocumentUploader` | `common/DocumentUploader.tsx` | KYC document camera/upload widget. |

## 3. Admin Panel (`admin-panel/src/components/`)
- `ui.jsx` — Shared `Button`, `Card`, `Field`, `Input`, `Modal`, `PageHeader`, `SearchInput`, `Select`, `Textarea`, `Badge`, `ProgressRing`, `RadialGauge`, `StatCard`.
- `Layout.jsx` — Collapsible sidebar, top search, dark mode, `AdminNotificationBell`.
- `TechnicianVerificationDrawer.jsx` & `PartnerApprovalServicesModal.jsx` — KYC & category approval workflows.
- `BookingWorkProofSection.jsx` & `ImageLightbox.jsx` — Start/completion/pause evidence viewer.
- `DynamicBannerEditor.jsx`, `HeroMarketplaceEditor.jsx`, `HomeSectionBannerSlidesEditor.jsx`, `ServiceTypeThemeEditor.jsx` — CMS & home/cleaning visual editors.
- `WallPanelDesignStudio.jsx` + `wall-panel/*` — Wall Panel studio tabs.
