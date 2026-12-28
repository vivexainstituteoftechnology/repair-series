const ALLOWED_MEDIA_HOSTS = new Set(["res.cloudinary.com"]);

/** Strictly validates an HTTPS URL hosted on Repair Series' Cloudinary domain. */
export function isTrustedCloudinaryUrl(raw: unknown): boolean {
  const s = String(raw || "").trim();
  if (!s) return false;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "https:" && ALLOWED_MEDIA_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function assertTrustedCloudinaryUrlOrEmpty(raw: unknown, label = "Media URL"): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (!isTrustedCloudinaryUrl(s)) {
    throw Object.assign(new Error(`${label} must be a valid HTTPS Cloudinary upload URL.`), {
      status: 400,
      code: "INVALID_MEDIA_URL",
    });
  }
  return s;
}
