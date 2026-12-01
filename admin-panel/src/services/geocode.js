/**
 * Geocode a postal address to WGS84 lat/lng using Google Maps Geocoding only.
 * - Uses VITE_GOOGLE_GEOCODING_API_KEY when set for direct browser geocoding.
 * - Otherwise calls the Repair Series backend Google Maps proxy (`/api/maps/geocode` on VITE_WEBSITE_API_URL).
 */

const memoryCache = new Map()

function cacheKey(text) {
  return text.trim().toLowerCase().replace(/\s+/g, ' ')
}

function getWebsiteApiOrigin() {
  return (import.meta.env.VITE_WEBSITE_API_URL || 'https://www.repairseries.in').replace(/\/$/, '')
}

async function geocodeGoogleDirect(address, apiKey) {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&components=country:IN&key=${apiKey}`
  const res = await fetch(url)
  const data = await res.json()
  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    throw new Error(data.error_message || `Google Geocoding: ${data.status || 'error'}`)
  }
  if (!data.results?.length) throw new Error('Address not found (Google Maps).')
  const loc = data.results[0].geometry.location
  const lat = Number(loc.lat)
  const lng = Number(loc.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Invalid coordinates from Google Maps.')
  return { lat, lng }
}

async function geocodeViaBackendGoogleProxy(address) {
  const origin = getWebsiteApiOrigin()
  const url = `${origin}/api/maps/geocode?address=${encodeURIComponent(address)}`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `Google Maps geocoding proxy failed (${res.status}).`)
  }
  const lat = Number(data.lat)
  const lng = Number(data.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error('Address not found on Google Maps.')
  }
  return { lat, lng }
}

/**
 * @param {string} addressText - Single-line search string (e.g. from formatBookingAddressForDisplay)
 * @returns {Promise<{ lat: number, lng: number }>}
 */
export async function geocodeAddressString(addressText) {
  const q = addressText.trim()
  if (!q) throw new Error('Cannot geocode an empty address.')

  const key = cacheKey(q)
  if (memoryCache.has(key)) {
    return memoryCache.get(key)
  }

  const googleKey = import.meta.env.VITE_GOOGLE_GEOCODING_API_KEY
  const result = googleKey
    ? await geocodeGoogleDirect(q, googleKey)
    : await geocodeViaBackendGoogleProxy(q)

  memoryCache.set(key, result)
  return result
}

export function clearGeocodeCache() {
  memoryCache.clear()
}
