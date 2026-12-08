import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./AuthContext";
import {
  LANGUAGE_OPTIONS,
  LanguageOption,
  SupportedLanguage,
  normalizeSupportedLanguage,
} from "../i18n/types";
import {
  getLanguageMeta,
  localizeRelativeDateHeading,
  setRuntimeLanguage,
  translate,
  translateStatusBadge,
} from "../i18n";
import type { TranslationKey } from "../i18n/dictionaries/en";

const LANGUAGE_STORAGE_KEY = "rs_partner_language_v1";

interface LanguageContextType {
  language: SupportedLanguage;
  languageMeta: LanguageOption;
  setLanguage: (lang: SupportedLanguage, options?: { syncProfile?: boolean }) => Promise<void>;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  getRelativeDateLabel: (dateKey: string, todayKey: string, tomorrowKey: string) => string;
  translateStatus: (params: {
    status?: string;
    lifecycleStatus?: string;
    assignmentStatus?: string;
  }) => {
    label: string;
    tone: "primary" | "success" | "warning" | "danger" | "info" | "neutral";
    dot: boolean;
  };
  ready: boolean;
}

const LanguageContext = createContext<LanguageContextType>({
  language: "en",
  languageMeta: LANGUAGE_OPTIONS[0],
  setLanguage: async () => {},
  t: (key, params) => translate("en", key, params),
  getRelativeDateLabel: (dateKey, todayKey, tomorrowKey) =>
    localizeRelativeDateHeading("en", dateKey, todayKey, tomorrowKey),
  translateStatus: (params) => translateStatusBadge("en", params),
  ready: false,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { partnerDoc } = useAuth();
  const [language, setLanguageState] = useState<SupportedLanguage>("en");
  const [ready, setReady] = useState(false);
  const manualOverrideRef = useRef(false);

  // Hydrate locally persisted language immediately on launch
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((saved) => {
        if (!active || !saved) return;
        const normalized = normalizeSupportedLanguage(saved);
        setLanguageState(normalized);
        setRuntimeLanguage(normalized);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Sync from partner Firestore doc if local preference was not manually changed in session
  useEffect(() => {
    if (manualOverrideRef.current) return;
    const docLang = partnerDoc?.preferredLanguage;
    if (!docLang) return;
    const normalized = normalizeSupportedLanguage(docLang);
    setLanguageState(normalized);
    setRuntimeLanguage(normalized);
    void AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, normalized).catch(() => undefined);
  }, [partnerDoc?.preferredLanguage]);

  const setLanguage = useCallback(
    async (next: SupportedLanguage, options?: { syncProfile?: boolean }) => {
      const normalized = normalizeSupportedLanguage(next);
      manualOverrideRef.current = true;
      setLanguageState(normalized);
      setRuntimeLanguage(normalized);
      try {
        await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
      } catch {
        /* ignore local persistence failures */
      }

      if (options?.syncProfile !== false && partnerDoc?.id) {
        try {
          await updateDoc(doc(db, "technicians", partnerDoc.id), {
            preferredLanguage: normalized,
          });
        } catch {
          /* non-fatal if offline or pre-registration */
        }
      }
    },
    [partnerDoc?.id],
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(language, key, params),
    [language],
  );

  const getRelativeDateLabel = useCallback(
    (dateKey: string, todayKey: string, tomorrowKey: string) =>
      localizeRelativeDateHeading(language, dateKey, todayKey, tomorrowKey),
    [language],
  );

  const translateStatus = useCallback(
    (params: { status?: string; lifecycleStatus?: string; assignmentStatus?: string }) =>
      translateStatusBadge(language, params),
    [language],
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        languageMeta: getLanguageMeta(language),
        setLanguage,
        t,
        getRelativeDateLabel,
        translateStatus,
        ready,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
