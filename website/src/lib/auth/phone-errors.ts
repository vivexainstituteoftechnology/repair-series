import { FirebaseError } from "firebase/app";
import { Capacitor } from "@capacitor/core";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, nested) => {
      if (typeof nested === "bigint") return String(nested);
      if (nested instanceof Error) {
        return {
          name: nested.name,
          message: nested.message,
          stack: nested.stack,
        };
      }
      return nested;
    });
  } catch {
    return String(value);
  }
}

function identityToolkitFromCustomData(customData: unknown): {
  status?: number;
  message?: string;
  errors?: unknown;
  raw?: unknown;
} {
  const data = asRecord(customData);
  if (!data) return {};
  const server =
    asRecord(data._serverResponse) ||
    asRecord(data.serverResponse) ||
    asRecord(data._serverError) ||
    null;
  if (!server) return { raw: customData };
  const nestedError = asRecord(server.error);
  const message =
    (typeof nestedError?.message === "string" && nestedError.message) ||
    (typeof server.message === "string" && server.message) ||
    undefined;
  const status =
    typeof nestedError?.code === "number"
      ? nestedError.code
      : typeof server.code === "number"
        ? server.code
        : undefined;
  return {
    status,
    message,
    errors: nestedError?.errors ?? server.errors,
    raw: server,
  };
}

export function serializePhoneAuthError(error: unknown): Record<string, unknown> {
  if (!error || typeof error !== "object") {
    return { raw: String(error) };
  }
  const e = error as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
    customData?: unknown;
    cause?: unknown;
  };
  const toolkit = identityToolkitFromCustomData(e.customData);
  const toJSON = (error as { toJSON?: () => unknown }).toJSON;
  const firebaseJson =
    error instanceof FirebaseError && typeof toJSON === "function"
      ? toJSON.call(error)
      : undefined;

  return {
    code: e.code != null ? String(e.code) : "(none)",
    message: e.message != null ? String(e.message) : "",
    name: e.name != null ? String(e.name) : "",
    customData: e.customData,
    identityToolkitMessage: toolkit.message || null,
    identityToolkitStatus: toolkit.status || null,
    identityToolkitErrors: toolkit.errors || null,
    identityToolkitResponse: toolkit.raw || null,
    cause:
      e.cause instanceof Error
        ? { name: e.cause.name, message: e.cause.message }
        : e.cause ?? null,
    firebaseJson: firebaseJson || null,
  };
}

export function inspectPhoneAuthError(error: unknown): { code: string; message: string } {
  const serialized = serializePhoneAuthError(error);
  return {
    code: String(serialized.code || ""),
    message: String(serialized.identityToolkitMessage || serialized.message || ""),
  };
}

export function formatPhoneAuthDebugLine(error: unknown): string {
  const serialized = serializePhoneAuthError(error);
  const toolkit = serialized.identityToolkitMessage
    ? String(serialized.identityToolkitMessage)
    : "";
  return [
    `[Firebase debug] code=${serialized.code}`,
    `message=${serialized.message || "(empty)"}`,
    toolkit ? `identityToolkit.message=${toolkit}` : null,
    serialized.identityToolkitStatus
      ? `identityToolkit.status=${serialized.identityToolkitStatus}`
      : null,
  ]
    .filter(Boolean)
    .join(" | ");
}

export function logPhoneOtpFailure(
  error: unknown,
  extra: Record<string, unknown> = {},
): { code: string; message: string } {
  const serialized = serializePhoneAuthError(error);
  const payload = {
    ...serialized,
    environment: process.env.NODE_ENV,
    ...extra,
  };
  console.error("OTP authentication failed " + safeJson(payload));
  return {
    code: String(serialized.code || ""),
    message: String(serialized.identityToolkitMessage || serialized.message || ""),
  };
}

export function toPhoneAuthUserError(error: unknown): Error {
  const mapped = mapPhoneAuthError(error);
  const debug = formatPhoneAuthDebugLine(error);
  const serialized = serializePhoneAuthError(error);
  return Object.assign(new Error(mapped), {
    name: "PhoneAuthError",
    code: serialized.code,
    customData: serialized.customData,
    identityToolkitMessage: serialized.identityToolkitMessage,
    debug,
  });
}

export function mapPhoneAuthError(error: unknown): string {
  const { code, message } = inspectPhoneAuthError(error);
  const blob = `${code} ${message}`.toUpperCase();

  if (code === "auth/invalid-phone-number" || blob.includes("INVALID_PHONE_NUMBER")) {
    return "Invalid phone number.";
  }
  if (code === "auth/missing-phone-number") {
    return "Enter your mobile number.";
  }
  if (
    code === "auth/quota-exceeded" ||
    code === "auth/too-many-requests" ||
    blob.includes("TOO_MANY_ATTEMPTS_TRY_LATER") ||
    blob.includes("BLOCKED ALL REQUESTS FROM THIS DEVICE") ||
    blob.includes("UNUSUAL ACTIVITY")
  ) {
    return "Too many OTP requests from this device. Please wait a while before retrying, or use a different mobile number.";
  }
  if (
    code === "auth/invalid-app-credential" ||
    blob.includes("INVALID_APP_CREDENTIAL") ||
    blob.includes("MISSING A VALID APP IDENTIFIER") ||
    blob.includes("PLAY_INTEGRITY") ||
    blob.includes("PLAY INTEGRITY") ||
    blob.includes("SAFETYNET") ||
    blob.includes("INVALID APP INFO") ||
    blob.includes("SHA-1") ||
    blob.includes("SHA-256")
  ) {
    if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
      return "App verification failed (Play Integrity / SHA fingerprint mismatch). Confirm SHA-1 & SHA-256 for this build are added in Firebase Console for com.repairseries.app, Play Integrity API is enabled in Google Cloud, and replace android/app/google-services.json.";
    }
    const host =
      typeof window !== "undefined" ? window.location.hostname : "";
    if (host === "localhost") {
      const port = typeof window !== "undefined" ? window.location.port || "3000" : "3000";
      const path = typeof window !== "undefined" ? window.location.pathname : "/auth";
      return `Real SMS OTP is blocked on localhost (auth/invalid-app-credential). Open http://127.0.0.1:${port}${path} after adding 127.0.0.1 to Firebase Authorized domains. Test numbers still work here.`;
    }
    return "App verification failed (auth/invalid-app-credential). Confirm this domain is in Firebase Authorized domains, then refresh and try once.";
  }
  if (
    blob.includes("HOSTNAME MATCH NOT FOUND") ||
    blob.includes("HOSTNAME_MATCH_NOT_FOUND")
  ) {
    const host = typeof window !== "undefined" ? window.location.hostname : "www.repairseries.in";
    return `Domain "${host}" is not authorized in Firebase Authentication (auth/captcha-check-failed: Hostname match not found). Please add "${host}" to Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (
    code === "auth/unauthorized-domain" ||
    blob.includes("UNAUTHORIZED_DOMAIN") ||
    blob.includes("UNAUTHORIZED DOMAIN")
  ) {
    const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
    return `Domain "${host}" is not authorized for Firebase Authentication. Please add "${host}" to Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (
    code === "auth/captcha-check-failed" ||
    blob.includes("CAPTCHA_CHECK_FAILED") ||
    blob.includes("MISSING_CLIENT_IDENTIFIER") ||
    blob.includes("MISSING CLIENT IDENTIFIER")
  ) {
    return "Verification check failed. Refresh the page and try again.";
  }
  if (
    code === "auth/invalid-verification-code" ||
    code === "auth/invalid-verification-id" ||
    blob.includes("SMS VERIFICATION CODE USED TO CREATE")
  ) {
    return "Invalid OTP. Please check the code and try again.";
  }
  if (
    code === "auth/code-expired" ||
    code === "auth/session-expired" ||
    blob.includes("SMS CODE HAS EXPIRED")
  ) {
    return "This OTP has expired. Request a new code.";
  }
  if (code === "auth/missing-verification-code") {
    return "Enter the 6-digit OTP.";
  }
  if (code === "auth/network-request-failed" || blob.includes("NETWORK ERROR")) {
    return "Network error. Check your connection and try again.";
  }
  if (code === "auth/user-disabled") {
    return "This account has been disabled. Contact support.";
  }
  if (
    code === "auth/billing-not-enabled" ||
    blob.includes("BILLING_NOT_ENABLED") ||
    blob.includes("BILLING NOT ENABLED")
  ) {
    return "Real SMS OTP requires Firebase Blaze billing. Test phone numbers still work without SMS.";
  }
  if (
    code === "auth/operation-not-allowed" ||
    blob.includes("OPERATION_NOT_ALLOWED") ||
    blob.includes("SIGN-IN PROVIDER IS DISABLED")
  ) {
    return "Phone login is not enabled. Please contact support.";
  }
  if (
    code === "auth/app-not-authorized" ||
    blob.includes("APP_NOT_AUTHORIZED") ||
    blob.includes("NOT AUTHORIZED TO USE FIREBASE AUTHENTICATION")
  ) {
    return "This app build is not authorized for Firebase Phone Auth. Please register its SHA-1 and SHA-256 fingerprints in Firebase Console.";
  }
  if (/already been rendered/i.test(message)) {
    return "Verification check failed. Refresh the page and try again.";
  }
  if (/blocked|suspended|pending/i.test(message)) return message;
  if (typeof window !== "undefined" && Capacitor.isNativePlatform() && message.trim()) {
    return `Authentication failed: ${message.trim().slice(0, 180)}`;
  }
  return "Authentication failed. Please try again.";
}
