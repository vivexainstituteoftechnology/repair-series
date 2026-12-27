import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { websiteApiUrl } from '../services/websiteOrigin'

function setLink(rel, href, type) {
  let link = document.querySelector(`link[rel="${rel}"]`)
  if (!link) {
    link = document.createElement('link')
    link.rel = rel
    document.head.appendChild(link)
  }
  if (type) link.type = type
  link.href = href
}

function buildFaviconUrl(rawUrl, version) {
  const raw = String(rawUrl || '').trim()
  if (!raw) return ''
  const transformed = raw.includes('res.cloudinary.com/') && raw.includes('/image/upload/')
    ? raw.replace('/image/upload/', '/image/upload/f_png,q_auto,c_pad,w_64,h_64/')
    : raw
  return version
    ? `${transformed}${transformed.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(version))}`
    : transformed
}

export function DynamicFavicon() {
  const [faviconUrl, setFaviconUrl] = useState('')

  useEffect(() => {
    let cancelled = false

    const apply = (raw, version) => {
      if (cancelled) return
      const next = buildFaviconUrl(raw, version)
      if (next) setFaviconUrl(next)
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
        const entry = data.logos?.admin
        apply(entry?.url || data.adminLogoUrl || '', entry?.updatedAt || '')
      },
      () => fetchFallback(),
    )
    return () => {
      cancelled = true
      unsub()
    }
  }, [])

  useEffect(() => {
    if (!faviconUrl) return
    setLink('icon', faviconUrl, 'image/png')
    setLink('shortcut icon', faviconUrl, 'image/png')
    setLink('apple-touch-icon', faviconUrl)
  }, [faviconUrl])

  return null
}
