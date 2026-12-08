const PRODUCTION_WEBSITE_ORIGIN = 'https://www.repairseries.in'

/**
 * Website origin that hosts Vercel/Next.js APIs. Never append /api here.
 */
export function websiteApiOrigin(raw = import.meta.env.VITE_WEBSITE_API_URL) {
  let origin = String(raw || '').trim()

  // In Node/functions environment (e.g. injected via Vercel service binding)
  if (!origin && typeof process !== 'undefined' && process.env?.WEBSITE_URL) {
    origin = String(process.env.WEBSITE_URL).trim()
  }

  // Only reuse browser origin when admin-panel is served on the same domain as website/
  if (!origin && typeof window !== 'undefined' && window.location?.origin) {
    const hostname = String(window.location.hostname || '').toLowerCase()
    const isSameWebsiteHost =
      hostname === 'repairseries.in' || hostname === 'www.repairseries.in'
    if (isSameWebsiteHost) {
      origin = window.location.origin
    }
  }

  if (!origin) {
    origin = PRODUCTION_WEBSITE_ORIGIN
  }

  return origin.replace(/\/$/, '').replace(/\/api$/i, '')
}

export function websiteApiUrl(path) {
  const origin = websiteApiOrigin()
  const suffix = String(path || '').replace(/^\/+/, '')
  if (!origin) return `/${suffix}`
  return `${origin}/${suffix}`
}
