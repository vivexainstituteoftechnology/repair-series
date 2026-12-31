export const CUSTOMER_COPY: Record<string, (s: string) => string> = {
  created: (s) =>
    `Your booking for ${s} is confirmed. We'll notify you when a partner is assigned.`,
  assigned: (s) => `A partner has been assigned to your ${s} booking.`,
  partner_assigned: (s) => `A partner has been assigned to your ${s} booking.`,
  accepted: (s) => `Your partner accepted the ${s} booking.`,
  rejected: (s) => `The assigned partner could not take your ${s} booking. We are reassigning.`,
  arriving: (s) => `Your partner is on the way for ${s}.`,
  started: (s) => `Your ${s} service has started.`,
  otp_ready: (s) =>
    `Your ${s} service OTP is ready. Open the app to share it with your partner.`,
  completed: (s) => `Your ${s} booking is complete. Thank you!`,
  cancelled: (s) => `Your ${s} booking has been cancelled.`,
  rescheduled: (s) =>
    `Your ${s} booking has been rescheduled. Open the app to see the new time.`,
  add_on_approval_needed: (s) =>
    `Your partner added extra items to ${s}. Open the app to review and approve.`,
  extras_added: (s) =>
    `Your partner added extra items to ${s}. Open the app to review and approve.`,
  add_on_approved: (s) => `Add-on services for ${s} were approved.`,
  add_on_rejected: (s) => `Add-on services for ${s} were not approved.`,
  job_pause_requested: (s) =>
    `Your partner requested to pause your ${s} job and schedule a return visit. Open the app to approve or decline.`,
  job_pause_approved: (s) => `Return visit scheduled for your paused ${s} booking.`,
  job_pause_rejected: (s) => `Pause request updated for your ${s} booking.`,
  job_resumed: (s) => `Your partner has resumed work on your ${s} service.`,
  payment_request: (s) =>
    `Payment requested for your ${s} booking. Open the app to pay.`,
  payment_received: (s) => `Payment received for your ${s} booking.`,
  invoice_generated: (s) => `Your invoice for ${s} is ready.`,
};

export const TECH_COPY: Record<string, (s: string, code: string) => string> = {
  booking_assigned: (s, code) =>
    `Nayi booking: ${s}${code ? ` (${code})` : ""}. Open app to accept & navigate.`,
  new_booking: (s, code) =>
    `Nayi booking: ${s}${code ? ` (${code})` : ""}. Open app to accept & navigate.`,
  created: (s, code) =>
    `Nayi booking: ${s}${code ? ` (${code})` : ""}. Open app to accept & navigate.`,
  assigned: (s, code) =>
    `Nayi booking: ${s}${code ? ` (${code})` : ""}. Open app to accept & navigate.`,
  booking_cancelled: (s) => `Booking cancelled: ${s}`,
  cancelled: (s) => `Booking cancelled: ${s}`,
  rescheduled: (s, code) =>
    `Booking rescheduled: ${s}${code ? ` (${code})` : ""}. Check updated slot in app.`,
  add_on_approved: (s) => `Customer approved changes for ${s}`,
  add_on_rejected: (s) => `Customer declined requested changes for ${s}`,
  job_pause_requested: (s) => `Pause approval sent to customer for ${s}`,
  job_pause_approved: (s) => `Customer approved pause & return slot for ${s}`,
  job_pause_rejected: (s) => `Customer declined return slot for ${s}`,
  job_resumed: (s) => `Job resumed for ${s}`,
  invoice_generated: (s) => `Invoice generated for ${s}`,
  partner_approved: () => `Your partner account was approved.`,
  partner_rejected: () => `Your partner application needs attention.`,
  kyc_approved: () => `Your KYC documents were approved.`,
  kyc_rejected: () => `Your KYC needs a correction. Open the app.`,
};

export function customerBody(eventType: string, serviceName: string): string {
  const s = (serviceName || "your service").trim() || "your service";
  const fn = CUSTOMER_COPY[eventType];
  return fn ? fn(s) : "Your booking has been updated.";
}

export function techBody(
  eventType: string,
  serviceName: string,
  bookingCode: string,
): string {
  const s = (serviceName || "Service").trim() || "Service";
  const fn = TECH_COPY[eventType] || TECH_COPY[techEventFrom(eventType)];
  return fn ? fn(s, bookingCode) : `Booking update: ${s}`;
}

const LOCALIZED_TECH_NEW_TITLE: Record<string, string> = {
  en: "New Booking",
  hi: "नई बुकिंग",
  hinglish: "Nayi Booking",
  mr: "नवीन बुकिंग",
  te: "కొత్త బుకింగ్",
  gu: "નવું બુકિંગ",
  bn: "নতুন বুকিং",
  ta: "புதிய முன்பதிவு",
  kn: "ಹೊಸ ಬುಕಿಂಗ್",
  ml: "പുതിയ ബുക്കിംഗ്",
  pa: "ਨਵੀਂ ਬੁਕਿੰਗ",
};

const LOCALIZED_TECH_UPDATE_TITLE: Record<string, string> = {
  en: "Repair Series Update",
  hi: "Repair Series अपडेट",
  hinglish: "Repair Series Update",
  mr: "Repair Series अपडेट",
  te: "Repair Series అప్‌డేట్",
  gu: "Repair Series અપડેટ",
  bn: "Repair Series আপডেট",
  ta: "Repair Series புதுப்பிப்பு",
  kn: "Repair Series ನವೀಕರಣ",
  ml: "Repair Series അപ്‌ഡേറ്റ്",
  pa: "Repair Series ਅੱਪਡੇਟ",
};

const LOCALIZED_TECH_NEW_BODY: Record<string, (s: string, code: string) => string> = {
  en: (s, c) => `New booking: ${s}${c ? ` (${c})` : ""}. Open app to accept & navigate.`,
  hi: (s, c) => `नई बुकिंग: ${s}${c ? ` (${c})` : ""}। स्वीकार करने के लिए ऐप खोलें।`,
  hinglish: (s, c) => `Nayi booking: ${s}${c ? ` (${c})` : ""}. Open app to accept & navigate.`,
  mr: (s, c) => `नवीन बुकिंग: ${s}${c ? ` (${c})` : ""}. स्वीकारण्यासाठी ॲप उघडा.`,
  te: (s, c) => `కొత్త బుకింగ్: ${s}${c ? ` (${c})` : ""}. అంగీకరించడానికి యాప్ తెరవండి.`,
  gu: (s, c) => `નવું બુકિંગ: ${s}${c ? ` (${c})` : ""}. સ્વીકારવા માટે એપ ખોલો.`,
  bn: (s, c) => `নতুন বুকিং: ${s}${c ? ` (${c})` : ""}। গ্রহণ করতে অ্যাপ খুলুন।`,
  ta: (s, c) => `புதிய முன்பதிவு: ${s}${c ? ` (${c})` : ""}. ஏற்க செயலியைத் திறக்கவும்.`,
  kn: (s, c) => `ಹೊಸ ಬುಕಿಂಗ್: ${s}${c ? ` (${c})` : ""}. ಸ್ವೀಕರಿಸಲು ಆ್ಯಪ್ ತೆರೆಯಿರಿ.`,
  ml: (s, c) => `പുതിയ ബുക്കിംഗ്: ${s}${c ? ` (${c})` : ""}. സ്വീകരിക്കാൻ ആപ്പ് തുറക്കുക.`,
  pa: (s, c) => `ਨਵੀਂ ਬੁਕਿੰਗ: ${s}${c ? ` (${c})` : ""}। ਸਵੀਕਾਰ ਕਰਨ ਲਈ ਐਪ ਖੋਲ੍ਹੋ।`,
};

export function techTitleLocalized(langRaw: unknown, isNewBooking: boolean): string {
  const lang = String(langRaw || "en").trim().toLowerCase();
  if (isNewBooking) return LOCALIZED_TECH_NEW_TITLE[lang] || LOCALIZED_TECH_NEW_TITLE.en;
  return LOCALIZED_TECH_UPDATE_TITLE[lang] || LOCALIZED_TECH_UPDATE_TITLE.en;
}

export function techBodyLocalized(
  langRaw: unknown,
  eventType: string,
  serviceName: string,
  bookingCode: string,
): string {
  const lang = String(langRaw || "en").trim().toLowerCase();
  const s = (serviceName || "Service").trim() || "Service";
  if (eventType === "booking_assigned" || eventType === "new_booking" || eventType === "created" || eventType === "assigned") {
    const fn = LOCALIZED_TECH_NEW_BODY[lang] || LOCALIZED_TECH_NEW_BODY.en;
    return fn(s, bookingCode);
  }
  return techBody(eventType, s, bookingCode);
}

export function techEventFrom(eventType: string): string {
  const t = String(eventType || "").toLowerCase();
  if (
    t === "assigned" ||
    t === "created" ||
    t === "partner_assigned" ||
    t === "new_booking"
  ) {
    return "booking_assigned";
  }
  if (t === "cancelled") return "booking_cancelled";
  return eventType;
}

export function isNewBookingEvent(eventType: string): boolean {
  const t = String(eventType || "").trim().toLowerCase();
  return t === "booking_assigned" || t === "new_booking";
}

/** Versioned channel — Android cannot change sound/importance on an existing channel id. */
export const ANDROID_NEW_BOOKING_CHANNEL = "incoming-booking-v2";
export const BOOKING_ALERT_SOUND = "booking_alert.mp3";

export const ANDROID_BOOKING_UPDATES_CHANNEL = "booking-updates-v2";

export function channelFor(eventType: string): string {
  return isNewBookingEvent(eventType) ? ANDROID_NEW_BOOKING_CHANNEL : ANDROID_BOOKING_UPDATES_CHANNEL;
}

export function soundFor(eventType: string): string {
  return isNewBookingEvent(eventType) ? BOOKING_ALERT_SOUND : "default";
}
