import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'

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
 * Reads settings/app.logos.admin with localStorage caching and clean monogram fallback.
 */
export function BrandLogo({
  size = 128,
  className = 'size-8 object-contain',
  alt = 'RepairSeries Admin Logo',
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
    if (!db) return undefined
    const unsub = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (!snap.exists()) return
        const data = snap.data() || {}
        const adminEntry = data.logos?.admin
        const url = String(adminEntry?.url || data.adminLogoUrl || '').trim()
        const updatedAt = adminEntry?.updatedAt || null
        if (url) {
          const next = { url, updatedAt }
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
      },
      () => {},
    )
    return () => unsub()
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
