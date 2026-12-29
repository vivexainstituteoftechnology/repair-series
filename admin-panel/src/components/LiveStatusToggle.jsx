import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { toast } from 'sonner'
import { Card } from './ui'
import { db } from '../firebase/config'
import { ComingSoonConfirmModal } from './ComingSoonToggleModal'

export function LiveComingSoonSwitch({
  isLive,
  disabled = false,
  onToggle,
  compact = false,
  label,
}) {
  return (
    <div className="inline-flex items-center gap-2">
      <span
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${
          isLive
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
        }`}
      >
        {isLive ? 'Live' : 'Coming Soon'}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={isLive}
        aria-label={label || (isLive ? 'Mark as Coming Soon' : 'Turn Live')}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          onToggle?.()
        }}
        className={`relative inline-flex ${
          compact ? 'h-5 w-9' : 'h-6 w-11'
        } shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 disabled:opacity-50 ${
          isLive ? 'bg-emerald-600' : 'bg-amber-500'
        }`}
      >
        <span
          className={`inline-block ${
            compact ? 'size-3.5' : 'size-4'
          } transform rounded-full bg-white shadow transition-transform duration-200 ${
            isLive
              ? compact
                ? 'translate-x-4.5'
                : 'translate-x-6'
              : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}

export function WallPanelComingSoonCard() {
  const [comingSoon, setComingSoon] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (!db) return undefined
    const unsub = onSnapshot(doc(db, 'settings', 'featureFlags'), (snap) => {
      if (!snap.exists()) {
        setComingSoon(false)
        return
      }
      const data = snap.data() || {}
      setComingSoon(Boolean(data?.verticals?.wallPanelComingSoon))
    })
    return () => unsub()
  }, [])

  const applyChange = async (nextComingSoon) => {
    if (!db) return
    setBusy(true)
    try {
      await setDoc(
        doc(db, 'settings', 'featureFlags'),
        {
          verticals: { wallPanelComingSoon: nextComingSoon },
          wallPanel: !nextComingSoon,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
      setConfirmOpen(false)
      toast.success(
        nextComingSoon
          ? 'Wall Panel vertical marked as Coming Soon.'
          : 'Wall Panel vertical is now Live.',
      )
    } catch (err) {
      toast.error(err?.message || 'Could not update Wall Panel status.')
    } finally {
      setBusy(false)
    }
  }

  const handleToggle = () => {
    if (busy) return
    if (!comingSoon) {
      setConfirmOpen(true)
    } else {
      void applyChange(false)
    }
  }

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4 border border-[#E2E8F0] p-4 sm:p-5 dark:border-slate-700">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Wall Panel Live / Coming Soon
          </h3>
          <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            Turn the entire Wall Panel vertical (studio routes &amp; bottom dock tab) Live or Coming
            Soon instantly without redeploying.
          </p>
        </div>

        <LiveComingSoonSwitch
          isLive={!comingSoon}
          disabled={busy}
          onToggle={handleToggle}
          label="Toggle Wall Panel Live or Coming Soon"
        />
      </Card>

      <ComingSoonConfirmModal
        open={confirmOpen}
        targetName="Wall Panels"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void applyChange(true)}
      />
    </>
  )
}
