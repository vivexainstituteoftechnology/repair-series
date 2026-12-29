import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { websiteApiUrl } from '../services/websiteOrigin'

const CACHE_KEY = 'rs_admin_brand_logo_v2'

function optimizeLogo(rawUrl, size = 128, version) {
  const base = String(rawUrl || '').trim()
  if (!base) return ''
  if (base.includes('res.cloudinary.com/') && base.includes('/image/upload/')) {
    const transform = `f_auto,q_auto,c_fit,w_${size},h_${size}`
    const injected = base.includes(`/image/upload/${transform}/`)
      ? base
      : base.replace('/image/upload/', `/image/upload/${transform}/`)
    return version
      ? `${injected}${injected.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(version))}`
      : injected
  }
  return base
}

/**
 * Dynamic-only Admin Panel logo (zero static /logo.png asset).
 * Reads settings/app.logos.admin with localStorage caching, /api/settings/public fallback,
 * and clean monogram fallback.
 */
export function BrandLogo({
  size = 128,
  className = 'size-8 object-contain',
  alt = 'Repair Series Admin Logo',
}) {
  const [logo, setLogo] = useState(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY)
      return raw ? JSON.parse(raw) : { url: '' }
    } catch {
      return { url: '' }
    }
  })
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false

    const apply = (rawUrl, updatedAt) => {
      if (cancelled) return
      const url = String(rawUrl || '').trim()
      if (url) {
        const next = { url, updatedAt: updatedAt || null }
        setLogo(next)
        setFailed(false)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(next))
        } catch {
          /* ignore quota */
        }
      } else {
        setLogo({ url: '' })
      }
    }

    const fetchFallback = () => {
      fetch(websiteApiUrl('/api/settings/public'))
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (cancelled || !json) return
          const entry = json.logos?.admin
          if (entry?.url) apply(entry.url, entry.updatedAt)
        })
        .catch(() => {})
    }

    if (!db) {
      fetchFallback()
      return () => {
        cancelled = true
      }
    }

    const unsub = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (!snap.exists()) {
          fetchFallback()
          return
        }
        const data = snap.data() || {}
        const adminEntry = data.logos?.admin
        apply(adminEntry?.url || data.adminLogoUrl || '', adminEntry?.updatedAt || null)
      },
      () => fetchFallback(),
    )
    return () => {
      cancelled = true
      unsub()
    }
  }, [])

  const src = failed || !logo?.url ? '' : optimizeLogo(logo.url, size, logo.updatedAt)
  if (!src) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={`inline-flex items-center justify-center rounded-lg bg-primary-50 text-xs font-black text-primary-700 select-none dark:bg-primary-950 dark:text-primary-300 ${className}`}
      >
        RS
      </span>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => {
        if (!failed) setFailed(true)
      }}
    />
  )
}
