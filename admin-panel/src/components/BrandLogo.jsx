import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'

const CACHE_KEY = 'rs_admin_brand_logo_v1'
const DEFAULT_LOGO = `${import.meta.env.BASE_URL}logo.png`

function optimizeLogo(rawUrl, size = 128, version) {
  const base = String(rawUrl || '').trim()
  if (!base) return DEFAULT_LOGO
  if (base.includes('res.cloudinary.com/') && base.includes('/image/upload/')) {
    const transform = `f_auto,q_auto,c_fit,w_${size},h_${size}`
    const injected = base.includes(`/image/upload/${transform}/`)
      ? base
      : base.replace('/image/upload/', `/image/upload/${transform}/`)
    return version ? `${injected}${injected.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(version))}` : injected
  }
  return base
}

export function BrandLogo({ size = 128, className = 'size-8 object-contain', alt = 'RepairSeries Logo' }) {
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
        const url = String(data.brandLogoUrl || '').trim()
        const updatedAt = data.brandLogoUpdatedAt || null
        if (url) {
          const next = { url, updatedAt }
          setLogo(next)
          setFailed(false)
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(next))
          } catch {
            /* ignore quota */
          }
        }
      },
      () => {},
    )
    return () => unsub()
  }, [])

  const src = failed || !logo?.url ? DEFAULT_LOGO : optimizeLogo(logo.url, size, logo.updatedAt)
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
