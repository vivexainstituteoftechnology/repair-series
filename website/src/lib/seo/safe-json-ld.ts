/**
 * Safely serializes structured data for inline `<script type="application/ld+json">`.
 * Escapes `<`, `>`, and `&` so dynamic Firestore strings can never break out of the script tag.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}
