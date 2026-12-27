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
    desc: 'Signature Copper',
    bg1: '#C86A37',
    bg2: '#9A4206',
    fg: '#FFFFFF',
    accent: '#FDE7DD',
    ring: 'none',
    badgeBg: '#0F172A',
    badgeFg: '#FFFFFF',
  },
  {
    key: 'dark',
    label: 'Dark',
    desc: 'Midnight Slate',
    bg1: '#0F172A',
    bg2: '#1E293B',
    fg: '#E08652',
    accent: '#F8FAFC',
    ring: '#C86A37',
    badgeBg: '#C86A37',
    badgeFg: '#FFFFFF',
  },
  {
    key: 'festive',
    label: 'Festive',
    desc: 'Crimson & Gold',
    bg1: '#881337',
    bg2: '#C86A37',
    fg: '#FEF3C7',
    accent: '#F59E0B',
    ring: '#FBBF24',
    badgeBg: '#F59E0B',
    badgeFg: '#450A0A',
  },
  {
    key: 'minimal',
    label: 'Minimal',
    desc: 'Pure White',
    bg1: '#FFFFFF',
    bg2: '#F8FAFC',
    fg: '#0A0F1C',
    accent: '#C86A37',
    ring: '#E2E8F0',
    badgeBg: '#C86A37',
    badgeFg: '#FFFFFF',
  },
]

function LauncherIconPreview({ preset, isPartner = false }) {
  const gradId = `li-${isPartner ? 'p' : 'c'}-${preset.key}`
  return (
    <svg viewBox="0 0 512 512" className="size-14 rounded-2xl shadow-sm" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={preset.bg1} />
          <stop offset="100%" stopColor={preset.bg2} />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="108" fill={`url(#${gradId})`} />
      {preset.key === 'festive' ? (
        <>
          <path d="M96 96 L104 118 L126 126 L104 134 L96 156 L88 134 L66 126 L88 118 Z" fill="#FDE68A" opacity="0.95" />
          <path d="M412 88 L418 104 L434 110 L418 116 L412 132 L406 116 L390 110 L406 104 Z" fill="#FCD34D" opacity="0.9" />
          <circle cx="404" cy="396" r="8" fill="#FDE68A" opacity="0.8" />
          <circle cx="108" cy="400" r="6" fill="#FCD34D" opacity="0.8" />
        </>
      ) : null}
      {preset.ring !== 'none' ? (
        <rect
          x="20"
          y="20"
          width="472"
          height="472"
          rx="96"
          fill="none"
          stroke={preset.ring}
          strokeWidth={preset.key === 'minimal' ? 10 : 12}
          opacity="0.9"
        />
      ) : null}
      <circle cx="372" cy="144" r="18" fill={preset.accent} opacity="0.95" />
      <text
        x="256"
        y={isPartner ? 290 : 308}
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="900"
        fontSize={isPartner ? 186 : 210}
        letterSpacing="-10"
        fill={preset.fg}
      >
        RS
      </text>
      {isPartner ? (
        <>
          <rect x="174" y="346" width="164" height="58" rx="29" fill={preset.badgeBg} />
          <text
            x="256"
            y="386"
            textAnchor="middle"
            fontFamily="Arial, Helvetica, sans-serif"
            fontWeight="900"
            fontSize="34"
            letterSpacing="4"
            fill={preset.badgeFg}
          >
            PRO
          </text>
        </>
      ) : null}
    </svg>
  )
}

function normalizePreset(raw) {
  const s = String(raw || 'default').trim().toLowerCase()
  return PRESETS.some((p) => p.key === s) ? s : 'default'
}

export function LauncherIconsSettingsCard() {
  const [customerIcon, setCustomerIcon] = useState('default')
  const [partnerIcon, setPartnerIcon] = useState('default')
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
          setPartnerIcon(normalizePreset(data.launcherIcons?.partner))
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
            partner: partnerIcon,
            updatedAt: serverTimestamp(),
          },
        },
        { merge: true },
      )
      toast.success('Launcher icons updated! Apps will switch automatically on next open.')
    } catch (err) {
      toast.error(err?.message || 'Could not update launcher icons.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="space-y-6 rounded-3xl border border-slate-200 p-5 shadow-sm dark:border-slate-700 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 dark:bg-primary-950/60 dark:text-primary-300">
          <Smartphone className="size-5" />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Mobile App Launcher Icons (Instant Switch)
          </h2>
          <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-400">
            Selected icon applies automatically on users&apos; phones the next time they open the app
            (no redeploy required). For a brand-new custom icon design outside these presets, an app
            update is required.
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
            return (
              <button
                key={`customer-${p.key}`}
                type="button"
                disabled={loading || saving}
                onClick={() => setCustomerIcon(p.key)}
                className={`relative flex flex-col items-center gap-2 rounded-2xl border p-3 text-center transition-all active:scale-[0.98] ${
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
                <LauncherIconPreview preset={p} />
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

      {/* Partner App Selector */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Partner App Launcher Icon
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PRESETS.map((p) => {
            const active = partnerIcon === p.key
            return (
              <button
                key={`partner-${p.key}`}
                type="button"
                disabled={loading || saving}
                onClick={() => setPartnerIcon(p.key)}
                className={`relative flex flex-col items-center gap-2 rounded-2xl border p-3 text-center transition-all active:scale-[0.98] ${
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
                <LauncherIconPreview preset={p} isPartner />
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
            'Save Launcher Icons'
          )}
        </Button>
      </div>
    </Card>
  )
}
