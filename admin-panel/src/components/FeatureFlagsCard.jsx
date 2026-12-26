import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { toast } from 'sonner'
import { Card } from './ui'
import { db } from '../firebase/config'

const FLAG_DEFS = [
  { key: 'wallPanel', label: 'Wall Panel Studio', desc: 'Show Wall Panel showcase & booking flows.' },
  { key: 'chat', label: 'Live Chat Support', desc: 'Enable in-app customer/partner chat.' },
  { key: 'onlineVisitOnly', label: 'Online Visit-Only Settlement', desc: 'Allow online payment on visit-only closure.' },
  { key: 'promoBanners', label: 'Promotional Hero Banners', desc: 'Display hero carousel banners on home.' },
  { key: 'partnerOtpFallback', label: 'Partner OTP Fallback', desc: 'Allow "OTP nahi mila?" secure fallback flow.' },
  { key: 'dynamicLogo', label: 'Dynamic Brand Logo', desc: 'Use Cloudinary-hosted 512×512 brand logo.' },
]

export function FeatureFlagsCard() {
  const [flags, setFlags] = useState({
    wallPanel: true,
    chat: true,
    onlineVisitOnly: true,
    promoBanners: true,
    partnerOtpFallback: true,
    dynamicLogo: true,
  })
  const [savingKey, setSavingKey] = useState('')

  useEffect(() => {
    if (!db) return undefined
    const unsub = onSnapshot(doc(db, 'settings', 'featureFlags'), (snap) => {
      if (!snap.exists()) return
      const data = snap.data() || {}
      setFlags((prev) => {
        const next = { ...prev }
        for (const f of FLAG_DEFS) {
          if (typeof data[f.key] === 'boolean') next[f.key] = data[f.key]
        }
        return next
      })
    })
    return () => unsub()
  }, [])

  const toggleFlag = async (key) => {
    const nextVal = !flags[key]
    setSavingKey(key)
    try {
      await setDoc(
        doc(db, 'settings', 'featureFlags'),
        { [key]: nextVal, updatedAt: serverTimestamp() },
        { merge: true },
      )
      toast.success(`${key} ${nextVal ? 'enabled' : 'disabled'} instantly.`)
    } catch (err) {
      toast.error(err?.message || 'Could not update feature flag.')
    } finally {
      setSavingKey('')
    }
  }

  return (
    <Card className="p-4 sm:p-6">
      <h3 className="text-lg font-bold text-slate-900 dark:text-white">Feature Flags (Instant Toggle)</h3>
      <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
        Turn features on or off across Web, Customer App, and Partner App in real time without redeploying.
      </p>

      <div className="mt-4 divide-y divide-slate-200/80 dark:divide-slate-800">
        {FLAG_DEFS.map((f) => {
          const enabled = Boolean(flags[f.key])
          const busy = savingKey === f.key
          return (
            <div key={f.key} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">{f.label}</p>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{f.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                disabled={busy}
                onClick={() => toggleFlag(f.key)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 active:scale-95 ${
                  enabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                } ${busy ? 'opacity-60' : ''}`}
              >
                <span
                  className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform duration-200 ${
                    enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
