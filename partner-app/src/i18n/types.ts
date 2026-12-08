export type SupportedLanguage =
  | "en"
  | "hi"
  | "hinglish"
  | "mr"
  | "te"
  | "gu"
  | "bn"
  | "ta"
  | "kn"
  | "ml"
  | "pa";

export interface LanguageOption {
  code: SupportedLanguage;
  nativeName: string;
  englishName: string;
  localeTag: string;
}

export const SUPPORTED_LANGUAGE_CODES: SupportedLanguage[] = [
  "en",
  "hi",
  "hinglish",
  "mr",
  "te",
  "gu",
  "bn",
  "ta",
  "kn",
  "ml",
  "pa",
];

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "en", nativeName: "English", englishName: "English", localeTag: "en-IN" },
  { code: "hi", nativeName: "हिन्दी", englishName: "Hindi", localeTag: "hi-IN" },
  { code: "hinglish", nativeName: "Hinglish", englishName: "Hinglish", localeTag: "en-IN" },
  { code: "mr", nativeName: "मराठी", englishName: "Marathi", localeTag: "mr-IN" },
  { code: "te", nativeName: "తెలుగు", englishName: "Telugu", localeTag: "te-IN" },
  { code: "gu", nativeName: "ગુજરાતી", englishName: "Gujarati", localeTag: "gu-IN" },
  { code: "bn", nativeName: "বাংলা", englishName: "Bengali", localeTag: "bn-IN" },
  { code: "ta", nativeName: "தமிழ்", englishName: "Tamil", localeTag: "ta-IN" },
  { code: "kn", nativeName: "ಕನ್ನಡ", englishName: "Kannada", localeTag: "kn-IN" },
  { code: "ml", nativeName: "മലയാളം", englishName: "Malayalam", localeTag: "ml-IN" },
  { code: "pa", nativeName: "ਪੰਜਾਬੀ", englishName: "Punjabi", localeTag: "pa-IN" },
];

export function normalizeSupportedLanguage(raw: unknown): SupportedLanguage {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "hi" || s === "hindi") return "hi";
  if (s === "hinglish" || s === "hi-en") return "hinglish";
  if (s === "mr" || s === "marathi") return "mr";
  if (s === "te" || s === "telugu") return "te";
  if (s === "gu" || s === "gujarati") return "gu";
  if (s === "bn" || s === "bengali") return "bn";
  if (s === "ta" || s === "tamil") return "ta";
  if (s === "kn" || s === "kannada") return "kn";
  if (s === "ml" || s === "malayalam") return "ml";
  if (s === "pa" || s === "punjabi") return "pa";
  return "en";
}
