"use client";

const PRIVATE_SESSION_KEYS = [
  "rs_auth_return_url",
  "rs_pending_checkout_draft",
  "rs_customer_profile_cache",
  "rs_chat_session_cache",
];

/**
 * Clears user-specific local/session caches upon logout so private customer
 * details are isolated from subsequent sessions on the same browser or device.
 */
export function clearPrivateSessionCache() {
  if (typeof window === "undefined") return;
  for (const key of PRIVATE_SESSION_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  try {
    window.dispatchEvent(new Event("rs-private-cache-clear"));
  } catch {
    /* ignore */
  }
}
