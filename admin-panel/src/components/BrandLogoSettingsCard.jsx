import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { Image as ImageIcon, LoaderCircle, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card } from './ui'
import { auth, db } from '../firebase/config'
import { websiteApiUrl } from '../services/websiteOrigin'

function deriveSizeUrl(rawUrl, size, version) {
  const base = String(rawUrl || '').trim()
  if (!base) return ''
  if (base.includes('res.cloudinary.com/') && base.includes('/image/upload/')) {
    const injected = base.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_fit,w_${size},h_${size}/`)
    return version ? `${injected}${injected.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(version))}` : injected
  }
  return base
}

async function readImageDimensions(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new window.Image()
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight }
      URL.revokeObjectURL(objectUrl)
      resolve(dims)
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Could not decode selected image file.'))
    }
    img.src = objectUrl
  })
}

export function BrandLogoSettingsCard() {
  const [logoUrl, setLogoUrl] = useState('')
  const [version, setVersion] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)

  useEffect(() => {
    if (!db) return undefined
    const unsub = onSnapshot(doc(db, 'settings', 'app'), (snap) => {
      if (!snap.exists()) return
      const data = snap.data() || {}
      setLogoUrl(String(data.brandLogoUrl || '').trim())
      setVersion(String(data.brandLogoUpdatedAt || ''))
    })
    return () => unsub()
  }, [])

  const onSelectFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (file.type !== 'image/png' && !/\.png$/i.test(file.name)) {
      toast.error('Only PNG format is allowed for the dynamic brand logo.')
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Logo PNG must be 3 MB or smaller.')
      return
    }

    try {
      const { width, height } = await readImageDimensions(file)
      if (width !== 512 || height !== 512) {
        toast.error(`Brand logo must be exact 512×512 PNG (selected file is ${width}×${height}).`)
        return
      }
    } catch (err) {
      toast.error(err.message)
      return
    }

    const endpoint = websiteApiUrl('/api/admin/brand-logo')
    if (!endpoint) {
      toast.error('Set VITE_WEBSITE_API_URL to your website origin to upload the brand logo.')
      return
    }

    setUploading(true)
    try {
      const user = auth?.currentUser
      if (!user) throw new Error('Please sign in as admin.')
      const token = await user.getIdToken()
      const form = new FormData()
      form.append('file', file)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20000)
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer))

      const payload = await res.json().catch(() => ({}))
      if (!res.ok || !payload.brandLogoUrl) {
        throw new Error(payload.error || `Upload failed (${res.status})`)
      }
      setLogoUrl(payload.brandLogoUrl)
      setVersion(String(payload.brandLogoUpdatedAt || ''))
      toast.success('Brand logo updated! All apps will automatically sync optimized sizes.')
    } catch (err) {
      toast.error(err?.message || 'Brand logo upload failed.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Dynamic Brand Logo</h3>
          <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
            Upload a single <strong>512×512 PNG</strong>. Cloudinary automatically serves optimized sizes across Website, Customer App, Partner App &amp; Admin Panel.
          </p>
        </div>
        <input ref={fileRef} type="file" accept="image/png" className="sr-only" onChange={onSelectFile} />
        <Button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="gap-2">
          {uploading ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
          {uploading ? 'Uploading…' : logoUrl ? 'Replace 512×512 Logo' : 'Upload 512×512 Logo'}
        </Button>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {[
          { label: 'Header / Navbar (128px)', size: 128, box: 'size-14' },
          { label: 'Splash Screen (256px)', size: 256, box: 'size-20' },
          { label: 'Favicon / Mini (64px)', size: 64, box: 'size-10' },
        ].map((preview) => {
          const derived = logoUrl ? deriveSizeUrl(logoUrl, preview.size, version) : ''
          return (
            <div
              key={preview.size}
              className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/50"
            >
              <div className={`flex items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs ${preview.box}`}>
                {derived ? (
                  <img src={derived} alt={preview.label} className="size-full object-contain" />
                ) : (
                  <ImageIcon className="size-5 text-slate-300" />
                )}
              </div>
              <span className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-300">{preview.label}</span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
