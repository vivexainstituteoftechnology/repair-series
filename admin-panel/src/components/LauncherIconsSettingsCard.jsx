import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { Check, LoaderCircle, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card } from './ui'
import { db } from '../firebase/config'

const PRESETS = [
  {
    key: 'default',
    label: 'Default',
    desc: 'Standard Repair Series',
  },
  {
    key: 'diwali',
    label: 'Diwali',
    desc: 'Festive Lights Edition',
  },
  {
    key: 'xmas',
    label: 'Christmas',
    desc: 'Holiday Edition',
  },
  {
    key: 'republic_day',
    label: 'Republic Day',
    desc: 'Tricolor Edition',
  },
]

function normalizePreset(raw) {
  const s = String(raw || 'default').trim().toLowerCase()
  return PRESETS.some((p) => p.key === s) ? s : 'default'
}

export function LauncherIconsSettingsCard() {
  const [customerIcon, setCustomerIcon] = useState('default')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!db) {
      setLoading(false)
      return undefined
    }
    const unsub = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() || {}
          setCustomerIcon(normalizePreset(data.launcherIcons?.customer))
        }
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
    )
    return () => unsub()
  }, [])

  const onSave = async () => {
    if (!db) {
      toast.error('Firestore is not connected.')
      return
    }
    setSaving(true)
    try {
      await setDoc(
        doc(db, 'settings', 'app'),
        {
          launcherIcons: {
            customer: customerIcon,
            updatedAt: serverTimestamp(),
          },
        },
        { merge: true },
      )
      toast.success('Customer App launcher icon updated! It will switch automatically on next open.')
    } catch (err) {
      toast.error(err?.message || 'Could not update launcher icon.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="space-y-5 rounded-xl border border-[#E2E8F0] p-5 dark:border-slate-700 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 dark:bg-primary-950/60 dark:text-primary-300">
          <Smartphone className="size-5" />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Mobile App Launcher Icon
          </h2>
          <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-400">
            Select the active Android home-screen icon for the <strong>Customer App</strong>.
            The selected logo applies automatically on launch or resume with no app update needed.
          </p>
        </div>
      </div>

      {/* Customer App Selector */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Customer App Launcher Icon
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PRESETS.map((p) => {
            const active = customerIcon === p.key
            const previewSrc = `${import.meta.env.BASE_URL}launcher-icons/${p.key}.png`
            return (
              <button
                key={`customer-${p.key}`}
                type="button"
                disabled={loading || saving}
                onClick={() => setCustomerIcon(p.key)}
                className={`relative flex flex-col items-center gap-2.5 rounded-2xl border p-3.5 text-center transition-all active:scale-[0.98] ${
                  active
                    ? 'border-[#C86A37] bg-[#FDE7DD]/35 ring-2 ring-[#C86A37]/25 dark:bg-[#C86A37]/15'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/70'
                }`}
              >
                {active ? (
                  <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-[#C86A37] text-white">
                    <Check className="size-3 stroke-[3]" />
                  </span>
                ) : null}
                <div className="size-16 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-1 shadow-xs">
                  <img
                    src={previewSrc}
                    alt={`${p.label} launcher icon preview`}
                    className="size-full object-contain"
                  />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {p.label}
                  </div>
                  <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {p.desc}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-700/70">
        <Button type="button" disabled={loading || saving} onClick={onSave}>
          {saving ? (
            <>
              <LoaderCircle className="mr-2 size-4 animate-spin" />
              Saving…
            </>
          ) : (
            'Save Launcher Icon'
          )}
        </Button>
      </div>
    </Card>
  )
}
