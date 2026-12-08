import { EN_TRANSLATIONS, TranslationKey } from "./dictionaries/en";
import { HINGLISH_TRANSLATIONS, HI_TRANSLATIONS, TranslationDict } from "./dictionaries/hi_hinglish";
import { BN_TRANSLATIONS, GU_TRANSLATIONS, MR_TRANSLATIONS } from "./dictionaries/west_east";
import {
  KN_TRANSLATIONS,
  ML_TRANSLATIONS,
  PA_TRANSLATIONS,
  TA_TRANSLATIONS,
  TE_TRANSLATIONS,
} from "./dictionaries/south_north";
import { LANGUAGE_OPTIONS, SupportedLanguage, normalizeSupportedLanguage } from "./types";

const DICTIONARIES: Record<SupportedLanguage, TranslationDict> = {
  en: EN_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
  hinglish: HINGLISH_TRANSLATIONS,
  mr: MR_TRANSLATIONS,
  te: TE_TRANSLATIONS,
  gu: GU_TRANSLATIONS,
  bn: BN_TRANSLATIONS,
  ta: TA_TRANSLATIONS,
  kn: KN_TRANSLATIONS,
  ml: ML_TRANSLATIONS,
  pa: PA_TRANSLATIONS,
};

let activeLangRuntime: SupportedLanguage = "en";

export function setRuntimeLanguage(lang: SupportedLanguage) {
  activeLangRuntime = lang;
}

export function getRuntimeLanguage(): SupportedLanguage {
  return activeLangRuntime;
}

export function getLanguageMeta(lang: SupportedLanguage) {
  return LANGUAGE_OPTIONS.find((item) => item.code === lang) || LANGUAGE_OPTIONS[0];
}

export function translate(
  lang: SupportedLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const safeLang = normalizeSupportedLanguage(lang);
  const dict = DICTIONARIES[safeLang] || EN_TRANSLATIONS;
  let template = dict[key] ?? EN_TRANSLATIONS[key] ?? key;

  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      template = template.replace(
        new RegExp(`{{\\s*${paramKey}\\s*}}`, "g"),
        String(paramValue),
      );
    }
  }
  return template;
}

export function translateRuntime(
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  return translate(activeLangRuntime, key, params);
}

export function translateStatusBadge(
  lang: SupportedLanguage,
  params: {
    status?: string;
    lifecycleStatus?: string;
    assignmentStatus?: string;
  },
): {
  label: string;
  tone: "primary" | "success" | "warning" | "danger" | "info" | "neutral";
  dot: boolean;
} {
  const assignSt = String(params.assignmentStatus || "").toUpperCase();
  const lifeSt = String(params.lifecycleStatus || "").toUpperCase();
  const st = String(params.status || "").toLowerCase();

  if (assignSt === "OFFERED" || assignSt === "SEARCHING") {
    return { label: translate(lang, "status.newRequest"), tone: "warning", dot: true };
  }
  if (st === "paused" || lifeSt === "JOB_PAUSED") {
    return { label: translate(lang, "status.paused"), tone: "warning", dot: false };
  }
  if (st === "completed" || lifeSt === "COMPLETED") {
    return { label: translate(lang, "status.completed"), tone: "success", dot: false };
  }
  if (st === "cancelled" || lifeSt === "CANCELLED") {
    return { label: translate(lang, "status.cancelled"), tone: "danger", dot: false };
  }

  switch (lifeSt) {
    case "PARTNER_ON_THE_WAY":
      return { label: translate(lang, "status.onTheWay"), tone: "info", dot: true };
    case "PARTNER_ARRIVED":
      return { label: translate(lang, "status.arrived"), tone: "info", dot: true };
    case "JOB_PAUSE_REQUESTED":
      return { label: translate(lang, "status.pauseRequested"), tone: "warning", dot: true };
    case "ADDITIONAL_APPROVAL":
      return { label: translate(lang, "status.additionalApproval"), tone: "warning", dot: true };
    case "JOB_STARTED":
    case "DIAGNOSIS":
    case "WORK_IN_PROGRESS":
      return { label: translate(lang, "status.inProgress"), tone: "primary", dot: true };
    case "WORK_COMPLETED":
    case "PAYMENT_PENDING":
      return { label: translate(lang, "status.paymentPending"), tone: "warning", dot: true };
    case "PARTNER_ACCEPTED":
    default:
      return { label: translate(lang, "status.accepted"), tone: "primary", dot: true };
  }
}

export function formatDistanceHuman(distanceMeters: number): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return "0 m";
  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} m`;
  }
  return `${(distanceMeters / 1000).toFixed(2)} km`;
}

export function localizeRelativeDateHeading(
  lang: SupportedLanguage,
  dateKey: string,
  todayKey: string,
  tomorrowKey: string,
): string {
  if (dateKey === todayKey) return translate(lang, "common.today");
  if (dateKey === tomorrowKey) return translate(lang, "common.tomorrow");
  const [y, m, d] = String(dateKey || "").split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  const locale = getLanguageMeta(lang).localeTag;
  try {
    return dt.toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      weekday: "short",
    });
  } catch {
    return dt.toDateString();
  }
}

export function translateServerError(lang: SupportedLanguage, rawMessage?: string): string {
  const msg = String(rawMessage || "").trim();
  if (!msg) return translate(lang, "common.error");
  const lower = msg.toLowerCase();
  if (lower.includes("past") && (lower.includes("slot") || lower.includes("date"))) {
    return translate(lang, "calendar.pastSlotError");
  }
  if (lower.includes("500m") || lower.includes("500 m") || lower.includes("too far")) {
    return msg;
  }
  return msg;
}
