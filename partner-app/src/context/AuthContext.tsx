import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
} from "react";
import {
  User,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
} from "firebase/auth";
import {
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  getDoc,
  serverTimestamp,
} from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { auth, db } from "../services/firebase";
import { PartnerApi } from "../services/apiClient";
import {
  PartnerDoc,
  ShiftStatus,
  VerificationStatus,
} from "../types/partner";

const CACHE_PARTNER_PROFILE_PREFIX = "rs_partner_profile_cache_v2_";
const LEGACY_STORAGE_KEYS = [
  "rs_partner_session_phone",
  "rs_partner_doc_cache",
  "rs_partner_kyc_draft_v2",
];

export function normalizePartnerVerificationStatus(
  docData: PartnerDoc | null,
): VerificationStatus {
  if (!docData) return "pending";
  if (docData.suspended === true) return "suspended";

  const vStatus = String(
    docData.verificationStatus || docData.accountStatus || docData.status || "",
  )
    .trim()
    .toLowerCase();
  const kycStatus = String(docData.kyc?.status || "").trim().toLowerCase();

  if (vStatus === "suspended") return "suspended";
  if (vStatus === "rejected" || kycStatus === "rejected") return "rejected";
  if (
    (vStatus === "active" || vStatus === "approved") &&
    (!kycStatus || kycStatus === "approved")
  ) {
    return "approved";
  }
  if (kycStatus === "incomplete" || vStatus === "incomplete") return "incomplete";
  if (kycStatus === "under_review" || vStatus === "under_review") {
    return "under_review";
  }
  if (vStatus === "active" || vStatus === "approved") return "approved";
  return "pending";
}

export function isPartnerOperationalAccount(docData: PartnerDoc | null): boolean {
  if (!docData) return false;
  const st = normalizePartnerVerificationStatus(docData);
  return st === "approved" || st === "active";
}

interface AuthContextType {
  user: User | null;
  partnerDoc: PartnerDoc | null;
  isLoading: boolean;
  isOnline: boolean;
  isOperational: boolean;
  verificationStatus: VerificationStatus;
  authError: string | null;
  toggleOnlineStatus: () => Promise<{ ok: boolean; error?: string }>;
  setShiftStatus: (shift: ShiftStatus) => Promise<{ ok: boolean; error?: string }>;
  loginWithPassword: (
    identifier: string,
    password: string,
  ) => Promise<{ success: boolean; error?: string; code?: string }>;
  sendLoginOtp: (
    identifier: string,
  ) => Promise<{ ok: boolean; maskedEmail?: string; cooldownSeconds?: number; error?: string }>;
  verifyLoginOtp: (
    identifier: string,
    otp: string,
  ) => Promise<{ success: boolean; error?: string }>;
  registerFirebaseAccount: (
    email: string,
    password: string,
    legalName?: string,
  ) => Promise<{ user: User; error?: never }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithCustomToken: (token: string) => Promise<void>;
  registerPartnerProfile: (data: Partial<PartnerDoc>) => Promise<void>;
  updatePartnerProfile: (data: Partial<PartnerDoc>) => Promise<void>;
  logout: () => Promise<void>;
  refreshPartnerDoc: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  partnerDoc: null,
  isLoading: true,
  isOnline: false,
  isOperational: false,
  verificationStatus: "pending",
  authError: null,
  toggleOnlineStatus: async () => ({ ok: false }),
  setShiftStatus: async () => ({ ok: false }),
  loginWithPassword: async () => ({ success: false }),
  sendLoginOtp: async () => ({ ok: false }),
  verifyLoginOtp: async () => ({ success: false }),
  registerFirebaseAccount: async () => {
    throw new Error("AuthContext not mounted");
  },
  sendPasswordReset: async () => ({ ok: false }),
  loginWithCustomToken: async () => {},
  registerPartnerProfile: async () => {},
  updatePartnerProfile: async () => {},
  logout: async () => {},
  refreshPartnerDoc: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [partnerDoc, setPartnerDoc] = useState<PartnerDoc | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Sync Firebase Auth user -> live technicians/{uid} listener
  useEffect(() => {
    let partnerUnsub: (() => void) | undefined;
    let cancelled = false;

    const authUnsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (cancelled) return;
      partnerUnsub?.();
      partnerUnsub = undefined;

      setUser(firebaseUser);
      setAuthError(null);

      if (!firebaseUser) {
        setPartnerDoc(null);
        setIsLoading(false);
        return;
      }

      const uid = firebaseUser.uid;
      try {
        const cached = await AsyncStorage.getItem(`${CACHE_PARTNER_PROFILE_PREFIX}${uid}`);
        if (cached && !cancelled) {
          setPartnerDoc(JSON.parse(cached) as PartnerDoc);
        }
      } catch {
        /* ignore corrupt cache */
      }

      const techRef = doc(db, "technicians", uid);
      partnerUnsub = onSnapshot(
        techRef,
        (snap) => {
          if (cancelled) return;
          if (snap.exists()) {
            const nextDoc = { id: snap.id, ...snap.data() } as PartnerDoc;
            setPartnerDoc(nextDoc);
            AsyncStorage.setItem(
              `${CACHE_PARTNER_PROFILE_PREFIX}${uid}`,
              JSON.stringify(nextDoc),
            ).catch(() => {});
          } else {
            // Authenticated Firebase user who hasn't submitted registration/KYC yet
            const minimalIncomplete: PartnerDoc = {
              id: uid,
              name: firebaseUser.displayName || "Partner Onboarding",
              phone: firebaseUser.phoneNumber || "",
              email: firebaseUser.email || "",
              verificationStatus: "pending",
              status: "pending",
              shiftStatus: "Offline",
              kyc: { status: "incomplete", step: 1 },
            };
            setPartnerDoc(minimalIncomplete);
          }
          setIsLoading(false);
        },
        (err) => {
          console.error("Partner doc snapshot error:", err);
          if (!cancelled) {
            setAuthError("Unable to sync partner verification profile.");
            setIsLoading(false);
          }
        },
      );
    });

    return () => {
      cancelled = true;
      authUnsub();
      partnerUnsub?.();
    };
  }, []);

  const verificationStatus = useMemo(
    () => normalizePartnerVerificationStatus(partnerDoc),
    [partnerDoc],
  );
  const isOperational = verificationStatus === "approved" || verificationStatus === "active";

  const isOnline = Boolean(
    isOperational &&
      partnerDoc &&
      (partnerDoc.isOnline === true ||
        partnerDoc.shiftStatus === "Available" ||
        partnerDoc.shiftStatus === "Busy" ||
        (partnerDoc.status as string) === "Available"),
  );

  const setShiftStatus = useCallback(
    async (shift: ShiftStatus): Promise<{ ok: boolean; error?: string }> => {
      if (!partnerDoc?.id) return { ok: false, error: "Partner profile not loaded." };
      if (shift !== "Offline" && !isOperational) {
        return {
          ok: false,
          error: "Complete KYC verification before going online for bookings.",
        };
      }
      const nextOnline = shift === "Available" || shift === "Busy";
      try {
        const ref = doc(db, "technicians", partnerDoc.id);
        await updateDoc(ref, {
          shiftStatus: shift,
          status: shift,
          isOnline: nextOnline,
          updatedAt: serverTimestamp(),
        });
        return { ok: true };
      } catch (err: any) {
        console.error("Failed to update shift status:", err);
        return {
          ok: false,
          error: err?.message || "Could not update availability status.",
        };
      }
    },
    [partnerDoc?.id, isOperational],
  );

  const toggleOnlineStatus = useCallback(async () => {
    const targetShift: ShiftStatus = isOnline ? "Offline" : "Available";
    return setShiftStatus(targetShift);
  }, [isOnline, setShiftStatus]);

  const loginWithCustomToken = useCallback(async (token: string) => {
    await signInWithCustomToken(auth, token);
  }, []);

  const loginWithPassword = useCallback(
    async (
      identifier: string,
      password: string,
    ): Promise<{ success: boolean; error?: string; code?: string }> => {
      setAuthError(null);
      const cleanId = identifier.trim();
      if (!cleanId || !password) {
        return { success: false, error: "Enter mobile/email and password." };
      }
      try {
        const res = await PartnerApi.partnerLogin({
          identifier: cleanId,
          password,
        });
        if (!res?.customToken) {
          return { success: false, error: "Could not complete authentication." };
        }
        await signInWithCustomToken(auth, res.customToken);
        return { success: true };
      } catch (err: any) {
        if (err?.isNetworkError && cleanId.includes("@")) {
          try {
            await signInWithEmailAndPassword(auth, cleanId.toLowerCase(), password);
            return { success: true };
          } catch (fbErr: any) {
            return {
              success: false,
              error: fbErr?.message || "Invalid email or password.",
            };
          }
        }
        return {
          success: false,
          error: err?.message || "Sign in failed. Check your credentials.",
          code: err?.code,
        };
      }
    },
    [],
  );

  const sendLoginOtp = useCallback(async (identifier: string) => {
    setAuthError(null);
    try {
      const res = await PartnerApi.sendPartnerLoginOtp(identifier.trim());
      return {
        ok: true,
        maskedEmail: res.maskedEmail,
        cooldownSeconds: res.cooldownSeconds,
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || "Unable to send login OTP.",
      };
    }
  }, []);

  const verifyLoginOtp = useCallback(
    async (identifier: string, otp: string): Promise<{ success: boolean; error?: string }> => {
      setAuthError(null);
      try {
        const res = await PartnerApi.verifyPartnerLoginOtp({
          identifier: identifier.trim(),
          otp: otp.trim(),
        });
        if (!res?.customToken) {
          return { success: false, error: "Verification failed." };
        }
        await signInWithCustomToken(auth, res.customToken);
        return { success: true };
      } catch (err: any) {
        return {
          success: false,
          error: err?.message || "Invalid or expired OTP.",
        };
      }
    },
    [],
  );

  const registerFirebaseAccount = useCallback(
    async (email: string, password: string, legalName?: string): Promise<{ user: User }> => {
      const cleanEmail = email.trim().toLowerCase();
      if (auth.currentUser) {
        if (legalName && !auth.currentUser.displayName) {
          await updateProfile(auth.currentUser, { displayName: legalName }).catch(() => {});
        }
        return { user: auth.currentUser };
      }
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      if (legalName?.trim()) {
        await updateProfile(cred.user, { displayName: legalName.trim() }).catch(() => {});
      }
      return { user: cred.user };
    },
    [],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { ok: false, error: "Enter a valid registered email address first." };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Could not send password reset email." };
    }
  }, []);

  const registerPartnerProfile = useCallback(async (data: Partial<PartnerDoc>) => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error("Sign in or create an account before saving profile.");
    const ref = doc(db, "technicians", uid);
    const payload = {
      ...data,
      id: uid,
      verificationStatus: "pending" as VerificationStatus,
      status: "pending",
      shiftStatus: "Offline",
      isOnline: false,
      completedBookings: 0,
      pendingBookings: 0,
      rating: 5.0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload, { merge: true });
    setPartnerDoc(payload as unknown as PartnerDoc);
  }, []);

  const updatePartnerProfile = useCallback(
    async (data: Partial<PartnerDoc>) => {
      const targetId = partnerDoc?.id || auth.currentUser?.uid;
      if (!targetId) return;
      const ref = doc(db, "technicians", targetId);
      await updateDoc(ref, {
        ...data,
        updatedAt: serverTimestamp(),
      });
    },
    [partnerDoc?.id],
  );

  const refreshPartnerDoc = useCallback(async () => {
    const targetId = partnerDoc?.id || auth.currentUser?.uid;
    if (!targetId) return;
    try {
      const snap = await getDoc(doc(db, "technicians", targetId));
      if (snap.exists()) {
        const fresh = { id: snap.id, ...snap.data() } as PartnerDoc;
        setPartnerDoc(fresh);
        AsyncStorage.setItem(
          `${CACHE_PARTNER_PROFILE_PREFIX}${targetId}`,
          JSON.stringify(fresh),
        ).catch(() => {});
      }
    } catch (err) {
      console.error("Failed to refresh partner doc:", err);
    }
  }, [partnerDoc?.id]);

  const logout = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      await AsyncStorage.removeItem(`${CACHE_PARTNER_PROFILE_PREFIX}${uid}`).catch(() => {});
      await AsyncStorage.removeItem(`rs_partner_dashboard_cache_v1_${uid}`).catch(() => {});
    }
    for (const k of LEGACY_STORAGE_KEYS) {
      await AsyncStorage.removeItem(k).catch(() => {});
    }
    try {
      await signOut(auth);
    } catch {
      /* ignore */
    }
    setPartnerDoc(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        partnerDoc,
        isLoading,
        isOnline,
        isOperational,
        verificationStatus,
        authError,
        toggleOnlineStatus,
        setShiftStatus,
        loginWithPassword,
        sendLoginOtp,
        verifyLoginOtp,
        registerFirebaseAccount,
        sendPasswordReset,
        loginWithCustomToken,
        registerPartnerProfile,
        updatePartnerProfile,
        logout,
        refreshPartnerDoc,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
