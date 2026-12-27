"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { onAuthStateChanged } from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  Clock,
  Loader2,
} from "lucide-react";
import { WelcomeNameModal } from "@/components/auth/welcome-name-modal";
import { isCustomerProfileIncomplete } from "@/components/auth/complete-profile-gate";
import { PhoneRecaptchaBox } from "@/components/auth/phone-recaptcha";
import { OtpInput } from "@/components/auth/otp-input";
import {
  clearAuthReturnUrl,
  getAuthReturnUrl,
} from "@/lib/booking/draft";
import {
  OTP_LENGTH,
  formatNationalInput,
  parseIndiaMobile,
} from "@/lib/auth/phone";
import {
  clearPhoneVerifier,
  confirmCustomerOtp,
  resolveCustomerIdentity,
  sendCustomerOtp,
  signOutCustomer,
} from "@/lib/firebase/auth-phone";
import { getDb } from "@/lib/firebase/firestore";
import { BlockedAccountError } from "@/lib/firebase/auth-actions";
import { getCustomerProfile, isCustomerBlocked } from "@/lib/firebase/customer";
import { getAuthClient } from "@/lib/firebase/auth";

type Step = "phone" | "otp";

const RESEND_COOLDOWN_SECONDS = 30;
const subscribeNoop = () => () => {};

type WebOtpCredentialRequestOptions = CredentialRequestOptions & {
  otp?: { transport: string[] };
};

type WebOtpCredential = Credential & { code?: string };

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const db = useMemo(() => getDb(), []);

  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [needsNameModal, setNeedsNameModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [captchaMountKey, setCaptchaMountKey] = useState(0);

  const isNative = useSyncExternalStore(
    subscribeNoop,
    () => Capacitor.isNativePlatform(),
    () => false,
  );
  const clientLocSnapshot = useSyncExternalStore(
    subscribeNoop,
    () =>
      `${window.location.hostname}|${window.location.port}|${window.location.pathname}${window.location.search}`,
    () => "",
  );
  const [clientHost, clientPort, clientPathWithQuery] = clientLocSnapshot.split("|");
  const onLocalhost = !isNative && clientHost === "localhost";
  const loopbackAuthUrl = clientLocSnapshot
    ? `http://127.0.0.1${clientPort ? `:${clientPort}` : ""}${clientPathWithQuery || ""}`
    : "http://127.0.0.1:3000/auth";

  const verificationInFlightRef = useRef(false);
  const sendInFlightRef = useRef(false);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const returnUrl =
    searchParams.get("return") || getAuthReturnUrl() || (isNative ? "/" : "/dashboard/bookings");

  useEffect(() => {
    return () => {
      clearPhoneVerifier();
    };
  }, []);

  // Auto-focus phone input when entering Step 1
  useEffect(() => {
    if (step === "phone") {
      const id = window.setTimeout(() => {
        phoneInputRef.current?.focus();
      }, 80);
      return () => window.clearTimeout(id);
    }
  }, [step]);

  // If already logged in, redirect immediately
  useEffect(() => {
    const auth = getAuthClient();
    if (!auth) return undefined;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u && step === "phone" && !needsNameModal) {
        if (db) {
          const customer = await getCustomerProfile(db, u.uid).catch(() => null);
          if (customer && isCustomerProfileIncomplete(customer as Record<string, unknown>)) {
            setNeedsNameModal(true);
            return;
          }
        }
        router.replace(returnUrl);
      }
    });
    return () => unsub();
  }, [db, needsNameModal, returnUrl, router, step]);

  // Resend cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const finishLogin = useCallback(async () => {
    if (!db) throw new Error("Firebase is not configured.");
    const resolved = await resolveCustomerIdentity();
    const auth = getAuthClient();
    const uid = resolved.uid || auth?.currentUser?.uid;
    let customerDoc = null;
    if (uid) {
      customerDoc = await getCustomerProfile(db, uid).catch(() => null);
      if (isCustomerBlocked(customerDoc)) {
        await signOutCustomer();
        throw new BlockedAccountError();
      }
    }

    const mustCollectName =
      Boolean(resolved.needsName) ||
      (customerDoc
        ? isCustomerProfileIncomplete(customerDoc as Record<string, unknown>)
        : Boolean(resolved.created));

    if (mustCollectName) {
      setVerifying(false);
      verificationInFlightRef.current = false;
      setNeedsNameModal(true);
      return;
    }

    clearAuthReturnUrl();
    router.replace(returnUrl);
  }, [db, returnUrl, router]);

  const executeVerify = useCallback(
    async (codeToVerify: string) => {
      const clean = codeToVerify.replace(/\D/g, "");
      if (clean.length !== OTP_LENGTH) {
        setError("Enter the 6-digit verification code.");
        return;
      }
      if (verificationInFlightRef.current) return;
      verificationInFlightRef.current = true;
      setVerifying(true);
      setError(null);

      try {
        await confirmCustomerOtp(clean);
        await finishLogin();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Invalid verification code. Please try again.",
        );
        verificationInFlightRef.current = false;
        setVerifying(false);
      }
    },
    [finishLogin],
  );

  // Automatic WebOTP API listener (Android Chrome)
  useEffect(() => {
    if (isNative || step !== "otp") return undefined;
    if (typeof window === "undefined" || !("OTPCredential" in window)) return undefined;

    const ac = new AbortController();
    const requestOptions: WebOtpCredentialRequestOptions = {
      otp: { transport: ["sms"] },
      signal: ac.signal,
    };
    navigator.credentials
      .get(requestOptions)
      .then((cred) => {
        const content = cred as WebOtpCredential | null;
        if (content && typeof content.code === "string") {
          const detected = content.code.replace(/\D/g, "").slice(0, OTP_LENGTH);
          if (detected.length === OTP_LENGTH) {
            setOtp(detected);
            void executeVerify(detected);
          }
        }
      })
      .catch(() => {});

    return () => {
      ac.abort();
    };
  }, [isNative, step, executeVerify]);

  const onSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sendInFlightRef.current || loading || verifying) return;
    setError(null);

    const parsed = parseIndiaMobile(phone);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    sendInFlightRef.current = true;
    setLoading(true);
    try {
      const res = await sendCustomerOtp(parsed.national);
      if (res.alreadySignedIn) {
        await finishLogin();
        return;
      }
      setStep("otp");
      setOtp("");
      verificationInFlightRef.current = false;
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send OTP. Please check your network and try again.",
      );
      setCaptchaMountKey((k) => k + 1);
    } finally {
      sendInFlightRef.current = false;
      setLoading(false);
    }
  };

  const onResendOtp = async () => {
    if (sendInFlightRef.current || cooldown > 0 || loading || verifying) return;
    setError(null);
    const parsed = parseIndiaMobile(phone);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }

    sendInFlightRef.current = true;
    setLoading(true);
    try {
      await sendCustomerOtp(parsed.national);
      setOtp("");
      verificationInFlightRef.current = false;
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to resend OTP. Please wait a moment and try again.",
      );
    } finally {
      sendInFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleHeaderBack = () => {
    if (step === "otp") {
      setStep("phone");
      setOtp("");
      setError(null);
      verificationInFlightRef.current = false;
      return;
    }
    if (typeof window !== "undefined" && window.history.length > 1 && !isNative) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const phoneDigits = phone.replace(/\D/g, "");
  const isPhoneValid = phoneDigits.length === 10 && /^[6-9]/.test(phoneDigits);

  return (
    <div className="min-h-[100dvh] bg-white flex flex-col justify-between md:items-center md:justify-center md:bg-[#F8F6F4] md:py-10 md:px-4">
      <div className="flex flex-1 flex-col justify-between w-full bg-white md:flex-initial md:min-h-[580px] md:max-w-[440px] md:rounded-3xl md:border md:border-slate-200/80 md:shadow-lg md:overflow-hidden">
        {/* Top bar with back arrow + subtle hairline border */}
        <div>
          <header
            className="flex h-14 items-center border-b border-slate-200/80 bg-white px-2"
          >
            <button
              type="button"
              onClick={handleHeaderBack}
              aria-label={step === "otp" ? "Back to phone number" : "Go back"}
              className="flex size-10 items-center justify-center rounded-full text-slate-800 transition active:scale-95 hover:bg-slate-100"
            >
              <ArrowLeft className="size-5" />
            </button>
          </header>

          {/* Main Left-Aligned Content */}
          <div className="px-6 pt-8 pb-6">
            {step === "phone" ? (
              <form id="rs-phone-form" onSubmit={onSendOtp} className="space-y-6">
                {/* Brand Copper Phone + soft peach message bubble icon (matches reference) */}
                <div className="inline-flex" aria-hidden="true">
                  <svg width="44" height="44" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="20" y="6" width="18" height="14" rx="4" fill="#FDE7DD" />
                    <path d="M24 20L20 24V20H24Z" fill="#FDE7DD" />
                    <path
                      d="M15.8 10.6C15.1 9.1 13.7 8.4 12.1 8.6L9.4 9C7.8 9.2 6.7 10.6 6.9 12.2C8.3 22.8 16.2 30.7 26.8 32.1C28.4 32.3 29.8 31.2 30 29.6L30.4 26.9C30.6 25.3 29.9 23.9 28.4 23.2L24.9 21.5C23.5 20.8 21.8 21.2 20.9 22.4L19.4 24.2C16.9 22.8 14.8 20.7 13.4 18.2L15.2 16.7C16.4 15.8 16.8 14.1 16.1 12.7L15.8 10.6Z"
                      fill="#C86A37"
                    />
                  </svg>
                </div>

                <div>
                  <h1 className="text-[26px] font-extrabold tracking-tight leading-tight text-[#0A0F1C]">
                    Enter your phone number
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
                    We&apos;ll send you a text with a verification code. Standard tariff may apply.
                  </p>
                </div>

                {/* Single unified rounded input container */}
                <div
                  className={`flex h-13 w-full overflow-hidden rounded-xl border bg-white transition-all ${
                    error
                      ? "border-rose-400 ring-2 ring-rose-100"
                      : "border-[#E2E8F0] focus-within:border-[#C86A37] focus-within:ring-2 focus-within:ring-[#C86A37]/20"
                  }`}
                >
                  <div className="flex shrink-0 items-center gap-1 border-r border-[#E2E8F0] bg-white px-3.5 text-sm font-semibold text-[#1E293B] select-none">
                    <span>+91</span>
                    <ChevronDown className="size-3.5 text-[#64748B]" />
                  </div>
                  <input
                    ref={phoneInputRef}
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={10}
                    value={phoneDigits}
                    disabled={loading}
                    onChange={(ev) => {
                      const clean = formatNationalInput(ev.target.value).replace(/\D/g, "").slice(0, 10);
                      setPhone(clean);
                      if (error) setError(null);
                    }}
                    placeholder="Phone number"
                    aria-label="Phone number"
                    className="min-w-0 flex-1 bg-transparent px-3.5 text-base font-semibold tracking-wide text-[#0A0F1C] placeholder:text-[#94A3B8] placeholder:font-medium outline-none"
                  />
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                    <span className="leading-snug">{error}</span>
                  </div>
                ) : null}

                {onLocalhost ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                    Real SMS OTP is blocked on <span className="font-bold">localhost</span>. Use{" "}
                    <a className="font-bold underline" href={loopbackAuthUrl}>
                      {loopbackAuthUrl}
                    </a>{" "}
                    or Firebase test phone numbers.
                  </div>
                ) : null}

                {!isNative ? (
                  <PhoneRecaptchaBox
                    active
                    remountKey={captchaMountKey}
                    onVerifiedChange={() => {}}
                  />
                ) : null}
              </form>
            ) : (
              <div className="space-y-6">
                {/* Outlined phone with Brand Copper SMS bubble & dots (matches reference) */}
                <div className="inline-flex" aria-hidden="true">
                  <svg width="46" height="46" viewBox="0 0 46 46" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="14" y="6" width="22" height="34" rx="3.5" stroke="#0A0F1C" strokeWidth="2.2" fill="#FFFFFF" />
                    <line x1="21" y1="35" x2="29" y2="35" stroke="#0A0F1C" strokeWidth="2.2" strokeLinecap="round" />
                    <rect x="4" y="13" width="22" height="14" rx="3" fill="#C86A37" />
                    <path d="M10 27L6 31V27H10Z" fill="#C86A37" />
                    <circle cx="9.5" cy="20" r="1.4" fill="#FFFFFF" />
                    <circle cx="13.5" cy="20" r="1.4" fill="#FFFFFF" />
                    <circle cx="17.5" cy="20" r="1.4" fill="#FFFFFF" />
                    <circle cx="21.5" cy="20" r="1.4" fill="#FFFFFF" />
                  </svg>
                </div>

                <div>
                  <h1 className="text-[26px] font-extrabold tracking-tight leading-tight text-[#0A0F1C]">
                    Enter verification code
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
                    A 6-digit verification code has been sent on{" "}
                    <span className="font-semibold text-[#1E293B]">+91 {phoneDigits}</span>
                  </p>
                </div>

                <div>
                  <OtpInput
                    value={otp}
                    onChange={(val) => {
                      setOtp(val);
                      if (error) setError(null);
                    }}
                    onComplete={(code) => {
                      void executeVerify(code);
                    }}
                    disabled={loading || verifying}
                    hasError={Boolean(error)}
                    autoFocus
                  />

                  {verifying ? (
                    <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-[#C86A37]">
                      <Loader2 className="size-4 animate-spin" />
                      <span>Verifying code...</span>
                    </div>
                  ) : null}
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                    <span className="leading-snug">{error}</span>
                  </div>
                ) : null}

                {/* Subtle dashed divider + Resend row */}
                <div className="border-t border-dashed border-[#E2E8F0] pt-5 space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1E293B]">Resend the code on</span>
                    <span className="inline-flex items-center gap-1 font-bold tabular-nums text-[#0A0F1C]">
                      <Clock className="size-3.5 text-[#0A0F1C]" />
                      {formatCountdown(cooldown)}
                    </span>
                  </div>

                  <div>
                    <button
                      type="button"
                      disabled={loading || verifying || cooldown > 0}
                      onClick={() => void onResendOtp()}
                      className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-5 text-xs font-bold transition active:scale-95 ${
                        cooldown > 0 || loading || verifying
                          ? "border-[#E2E8F0] bg-white text-[#94A3B8] cursor-not-allowed"
                          : "border-[#C86A37] bg-white text-[#C86A37] hover:bg-[#FDE7DD]/40"
                      }`}
                    >
                      {loading ? <Loader2 className="size-3.5 animate-spin" /> : null}
                      <span>SMS</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom-anchored CTA area (Step 1) */}
        {step === "phone" ? (
          <div
            className="bg-white px-6 pt-3 pb-6 space-y-3.5"
            style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 0px))" }}
          >
            <p className="text-center text-xs leading-relaxed text-[#64748B]">
              By continuing, you agree to our{" "}
              <Link href="/terms" className="font-semibold text-[#C86A37] underline underline-offset-2">
                T&amp;C
              </Link>{" "}
              and{" "}
              <Link
                href="/privacy-policy"
                className="font-semibold text-[#C86A37] underline underline-offset-2"
              >
                Privacy policy
              </Link>
            </p>
            <button
              type="submit"
              form="rs-phone-form"
              disabled={loading || !isPhoneValid}
              className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold transition-all active:scale-[0.98] ${
                isPhoneValid && !loading
                  ? "bg-[#C86A37] text-white shadow-sm hover:bg-[#9A4206]"
                  : "bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed"
              }`}
            >
              {loading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Sending code...</span>
                </>
              ) : (
                "Continue"
              )}
            </button>
          </div>
        ) : (
          <div className="px-6 pb-6" style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 0px))" }} />
        )}
      </div>

      <WelcomeNameModal
        open={needsNameModal}
        onCompleted={() => {
          setNeedsNameModal(false);
          clearAuthReturnUrl();
          router.replace(returnUrl);
        }}
      />
    </div>
  );
}
