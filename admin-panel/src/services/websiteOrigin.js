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

  // Only reuse browser origin when admin-panel is served on the same domain as website/,
  // or point to the local/LAN Next.js dev server during local Vite development.
  if (!origin && typeof window !== 'undefined' && window.location?.origin) {
    const hostname = String(window.location.hostname || '').toLowerCase()
    const isSameWebsiteHost =
      hostname === 'repairseries.in' || hostname === 'www.repairseries.in'
    const isLocalOrLanHost =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      /^192\.168\.\d+\.\d+$/.test(hostname) ||
      /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(hostname)
    if (isSameWebsiteHost) {
      origin = window.location.origin
    } else if (isLocalOrLanHost && import.meta.env.DEV) {
      const apiHost = hostname === 'localhost' || hostname === '127.0.0.1' ? 'localhost' : hostname
      origin = `http://${apiHost}:3000`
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
