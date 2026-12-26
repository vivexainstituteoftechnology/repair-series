import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { Image as ImageIcon, LoaderCircle, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card } from './ui'
import { auth, db } from '../firebase/config'
import { websiteApiUrl } from '../services/websiteOrigin'

const LOGO_TARGETS = [
  {
    key: 'customer',
    title: 'Website & Customer App Logo',
    desc: 'Displayed on Customer Website & Capacitor Android/iOS App (header, splash, footer, favicon).',
  },
  {
    key: 'admin',
    title: 'Admin Panel Logo',
    desc: 'Displayed exclusively in the Admin Panel sidebar, login screen, and favicon.',
  },
  {
    key: 'partner',
    title: 'Partner App Logo',
    desc: 'Displayed exclusively in the Expo Partner App (splash, login, headers & profile).',
  },
]

function deriveSizeUrl(rawUrl, size, version) {
  const base = String(rawUrl || '').trim()
  if (!base) return ''
  if (base.includes('res.cloudinary.com/') && base.includes('/image/upload/')) {
    const injected = base.replace(
      '/image/upload/',
      `/image/upload/f_auto,q_auto,c_fit,w_${size},h_${size}/`,
    )
    return version
      ? `${injected}${injected.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(version))}`
      : injected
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

function SingleLogoCard({ target, entry }) {
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)
  const logoUrl = entry?.url || ''
  const version = entry?.updatedAt || ''

  const onSelectFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (file.type !== 'image/png' && !/\.png$/i.test(file.name)) {
      toast.error('Only PNG format is allowed for brand logos.')
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Logo PNG must be 3 MB or smaller.')
      return
    }

    try {
      const { width, height } = await readImageDimensions(file)
      if (width !== 512 || height !== 512) {
        toast.error(
          `${target.title} must be an exact 512×512 PNG (selected file is ${width}×${height}).`,
        )
        return
      }
    } catch (err) {
      toast.error(err.message)
      return
    }

    const endpoint = websiteApiUrl('/api/admin/brand-logo')
    if (!endpoint) {
      toast.error('Website API origin is not configured.')
      return
    }

    setUploading(true)
    try {
      const user = auth?.currentUser
      if (!user) throw new Error('Please sign in as admin.')
      const token = await user.getIdToken()
      const form = new FormData()
      form.append('app', target.key)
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
      toast.success(`${target.title} updated! Optimized sizes synced via Cloudinary.`)
    } catch (err) {
      toast.error(err?.message || 'Logo upload failed.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="text-base font-bold text-slate-900 dark:text-white">{target.title}</h4>
          <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            {target.desc}
          </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/png"
          className="sr-only"
          onChange={onSelectFile}
        />
        <Button
          type="button"
          size="sm"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="shrink-0 gap-1.5"
        >
          {uploading ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Upload className="size-3.5" />
          )}
          {uploading ? 'Uploading…' : logoUrl ? 'Replace 512×512 PNG' : 'Upload 512×512 PNG'}
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Header (128px)', size: 128, box: 'size-12' },
          { label: 'Splash (256px)', size: 256, box: 'size-16' },
          { label: 'Favicon (64px)', size: 64, box: 'size-9' },
        ].map((preview) => {
          const derived = logoUrl ? deriveSizeUrl(logoUrl, preview.size, version) : ''
          return (
            <div
              key={preview.size}
              className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50"
            >
              <div
                className={`flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1 shadow-2xs ${preview.box}`}
              >
                {derived ? (
                  <img src={derived} alt={preview.label} className="size-full object-contain" />
                ) : (
                  <ImageIcon className="size-4 text-slate-300" />
                )}
              </div>
              <span className="mt-1.5 text-center text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {preview.label}
              </span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function BrandLogoSettingsCard() {
  const [logos, setLogos] = useState({
    customer: { url: '', updatedAt: '' },
    admin: { url: '', updatedAt: '' },
    partner: { url: '', updatedAt: '' },
  })

  useEffect(() => {
    if (!db) return undefined
    const unsub = onSnapshot(doc(db, 'settings', 'app'), (snap) => {
      if (!snap.exists()) return
      const data = snap.data() || {}
      setLogos({
        customer: {
          url: String(data.logos?.customer?.url || data.customerLogoUrl || data.brandLogoUrl || ''),
          updatedAt: String(data.logos?.customer?.updatedAt || data.brandLogoUpdatedAt || ''),
        },
        admin: {
          url: String(data.logos?.admin?.url || data.adminLogoUrl || ''),
          updatedAt: String(data.logos?.admin?.updatedAt || ''),
        },
        partner: {
          url: String(data.logos?.partner?.url || data.partnerLogoUrl || ''),
          updatedAt: String(data.logos?.partner?.updatedAt || ''),
        },
      })
    })
    return () => unsub()
  }, [])

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
          Per-App Dynamic Brand Logos
        </h3>
        <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
          Upload separate <strong>512×512 PNG</strong> logos for Customer, Admin Panel, and Partner App. Cloudinary serves resized 64/128/256px variants automatically.
        </p>
      </div>
      {LOGO_TARGETS.map((target) => (
        <SingleLogoCard key={target.key} target={target} entry={logos[target.key]} />
      ))}
    </div>
  )
}
