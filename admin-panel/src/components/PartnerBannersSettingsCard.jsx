import { useEffect, useRef, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  LoaderCircle,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card, Field, Input } from './ui'
import { db } from '../firebase/config'
import { uploadMedia } from '../services/storageUpload'

function makeBannerId() {
  return `pb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
}

export function PartnerBannersSettingsCard() {
  const [banners, setBanners] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftLink, setDraftLink] = useState('')
  const [draftImageUrl, setDraftImageUrl] = useState('')
  const fileRef = useRef(null)

  useEffect(() => {
    if (!db) {
      setLoading(false)
      return undefined
    }
    const unsub = onSnapshot(
      doc(db, 'settings', 'partnerBanners'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() || {}
          const raw = Array.isArray(data.items) ? data.items : []
          setBanners(
            raw
              .map((it, idx) => ({
                id: String(it?.id || `pb_${idx}`),
                imageUrl: String(it?.imageUrl || '').trim(),
                title: String(it?.title || '').trim(),
                link: String(it?.link || '').trim(),
                active: it?.active !== false,
                order: Number.isFinite(Number(it?.order)) ? Number(it.order) : idx,
              }))
              .filter((it) => it.imageUrl)
              .sort((a, b) => a.order - b.order),
          )
        } else {
          setBanners([])
        }
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
    )
    return () => unsub()
  }, [])

  const persistBanners = async (nextItems, msg) => {
    if (!db) {
      toast.error('Firestore is not connected.')
      return
    }
    setSaving(true)
    try {
      const normalized = nextItems.map((it, idx) => ({
        id: it.id,
        imageUrl: it.imageUrl,
        title: String(it.title || '').trim(),
        link: String(it.link || '').trim(),
        active: it.active !== false,
        order: idx,
      }))
      await setDoc(
        doc(db, 'settings', 'partnerBanners'),
        {
          items: normalized,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
      setBanners(normalized)
      if (msg) toast.success(msg)
    } catch (err) {
      toast.error(err?.message || 'Could not save Partner Home Banners.')
    } finally {
      setSaving(false)
    }
  }

  const handleUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please select a valid image file (PNG, JPG, WebP, or GIF).')
      return
    }
    setUploading(true)
    try {
      const imageUrl = await uploadMedia(file, { folder: 'repair-series/partner-banners' })
      if (!imageUrl) throw new Error('Upload returned empty image URL.')
      const next = [
        ...banners,
        {
          id: makeBannerId(),
          imageUrl,
          title: draftTitle.trim(),
          link: draftLink.trim(),
          active: true,
          order: banners.length,
        },
      ]
      setDraftTitle('')
      setDraftLink('')
      await persistBanners(next, 'Partner banner uploaded and published!')
    } catch (err) {
      toast.error(err?.message || 'Banner upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const handleAddByUrl = async () => {
    const cleanUrl = draftImageUrl.trim()
    if (!cleanUrl) {
      toast.error('Please enter a banner image URL.')
      return
    }
    if (!/^https?:\/\//i.test(cleanUrl)) {
      toast.error('Image URL must start with https:// or http://')
      return
    }
    const next = [
      ...banners,
      {
        id: makeBannerId(),
        imageUrl: cleanUrl,
        title: draftTitle.trim(),
        link: draftLink.trim(),
        active: true,
        order: banners.length,
      },
    ]
    setDraftImageUrl('')
    setDraftTitle('')
    setDraftLink('')
    await persistBanners(next, 'Partner banner added from URL!')
  }

  const moveItem = (idx, dir) => {
    const targetIdx = idx + dir
    if (targetIdx < 0 || targetIdx >= banners.length) return
    const copy = [...banners]
    const [moved] = copy.splice(idx, 1)
    copy.splice(targetIdx, 0, moved)
    void persistBanners(copy, 'Banner order updated.')
  }

  const toggleActive = (id) => {
    const next = banners.map((b) => (b.id === id ? { ...b, active: !b.active } : b))
    void persistBanners(next, 'Banner visibility updated.')
  }

  const deleteBanner = (id) => {
    if (!window.confirm('Delete this Partner Home Banner?')) return
    const next = banners.filter((b) => b.id !== id)
    void persistBanners(next, 'Banner deleted.')
  }

  return (
    <Card className="space-y-5 rounded-xl border border-[#E2E8F0] p-5 dark:border-slate-700 sm:p-6">
      <div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Partner App Home Banners
        </h2>
        <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-400">
          Upload 16:9 banners shown at the top of the Partner App Home screen. Updates go live
          immediately without redeploying the app.
        </p>
      </div>

      {/* Add Banner Form */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50 sm:grid-cols-2">
        <Field label="Optional Title / Alt Text">
          <Input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="e.g. Gold Partner Bonus Offer"
            disabled={uploading || saving}
          />
        </Field>
        <Field label="Optional Redirect (Route or https:// URL)">
          <Input
            value={draftLink}
            onChange={(e) => setDraftLink(e.target.value)}
            placeholder="e.g. Target, Jobs, Earnings, or https://..."
            disabled={uploading || saving}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Banner Image URL (or upload a file below)">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                type="url"
                value={draftImageUrl}
                onChange={(e) => setDraftImageUrl(e.target.value)}
                placeholder="https://res.cloudinary.com/... or https://..."
                disabled={uploading || saving}
                className="flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                disabled={uploading || saving || !draftImageUrl.trim()}
                onClick={() => void handleAddByUrl()}
              >
                Add from URL
              </Button>
            </div>
          </Field>
        </div>
        <div className="sm:col-span-2 flex items-center justify-end">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleUpload}
          />
          <Button
            type="button"
            disabled={uploading || saving}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? (
              <>
                <LoaderCircle className="mr-2 size-4 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <ImagePlus className="mr-2 size-4" />
                Upload Banner Image
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Existing Banners List */}
      {loading ? (
        <p className="text-sm text-slate-500">Loading banners…</p>
      ) : banners.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs font-medium text-slate-500 dark:border-slate-700">
          No partner banners uploaded yet. The banner carousel stays hidden in the Partner App until
          at least one active banner exists.
        </p>
      ) : (
        <div className="space-y-3">
          {banners.map((b, idx) => (
            <div
              key={b.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/70 sm:flex-row sm:items-center"
            >
              <div className="aspect-[16/9] w-full shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:w-36">
                <img
                  src={b.imageUrl}
                  alt={b.title || 'Partner banner'}
                  className="size-full object-cover"
                />
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {b.title || `Banner #${idx + 1}`}
                </p>
                {b.link ? (
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    Link: {b.link}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-slate-400">No redirect link</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving || idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  title="Move Up"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={saving || idx === banners.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  title="Move Down"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => toggleActive(b.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${
                    b.active
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {b.active ? 'Active' : 'Hidden'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => deleteBanner(b.id)}
                  title="Delete Banner"
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
