import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { LoaderCircle, MessageSquareHeart } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card, Field, Input } from './ui'
import { db } from '../firebase/config'

const DEFAULT_FORM_URL = 'https://forms.gle/VJU5mk8V69bfe4yv7'
const DEFAULT_DELAY_MINUTES = 3

export function PostBookingFeedbackCard() {
  const [enabled, setEnabled] = useState(true)
  const [formUrl, setFormUrl] = useState(DEFAULT_FORM_URL)
  const [delayMinutes, setDelayMinutes] = useState(String(DEFAULT_DELAY_MINUTES))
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
          const cfg = snap.data()?.postBookingFeedback || {}
          setEnabled(cfg.enabled !== false)
          setFormUrl(String(cfg.formUrl || DEFAULT_FORM_URL).trim() || DEFAULT_FORM_URL)
          const d = Number(cfg.delayMinutes)
          setDelayMinutes(
            Number.isFinite(d) && d >= 1 && d <= 60 ? String(Math.round(d)) : String(DEFAULT_DELAY_MINUTES),
          )
        }
        setLoading(false)
      },
      () => setLoading(false),
    )
    return () => unsub()
  }, [])

  const onSave = async () => {
    if (!db) {
      toast.error('Firestore is not connected.')
      return
    }
    const cleanUrl = formUrl.trim()
    if (!/^https?:\/\//i.test(cleanUrl)) {
      toast.error('Please enter a valid Google Form URL starting with https://')
      return
    }
    const delay = Number(delayMinutes)
    if (!Number.isFinite(delay) || delay < 1 || delay > 60) {
      toast.error('Delay must be between 1 and 60 minutes.')
      return
    }

    setSaving(true)
    try {
      await setDoc(
        doc(db, 'settings', 'app'),
        {
          postBookingFeedback: {
            enabled,
            formUrl: cleanUrl,
            delayMinutes: Math.round(delay),
            updatedAt: serverTimestamp(),
          },
        },
        { merge: true },
      )
      toast.success(
        enabled
          ? 'Post-booking feedback enabled!'
          : 'Post-booking feedback turned OFF.',
      )
    } catch (err) {
      toast.error(err?.message || 'Could not save feedback settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="space-y-5 rounded-xl border border-[#E2E8F0] p-5 dark:border-slate-700 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF7ED] text-[#C86A37]">
            <MessageSquareHeart className="size-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Post-Booking Customer Feedback
            </h2>
            <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-400">
              Show a &ldquo;Please share your feedback&rdquo; popup on the Home page and send a push
              notification once per booking after the configured delay.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              enabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            {enabled ? 'ON' : 'OFF'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Toggle Post-Booking Customer Feedback"
            disabled={loading || saving}
            onClick={() => setEnabled((prev) => !prev)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 disabled:opacity-50 ${
              enabled ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block size-4 transform rounded-full bg-white shadow transition-transform duration-200 ${
                enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Field label="Google Form URL">
            <Input
              type="url"
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder={DEFAULT_FORM_URL}
              disabled={loading || saving}
            />
          </Field>
        </div>
        <Field label="Delay After Booking (mins)">
          <Input
            type="number"
            min="1"
            max="60"
            value={delayMinutes}
            onChange={(e) => setDelayMinutes(e.target.value)}
            disabled={loading || saving}
          />
        </Field>
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-700/70">
        <Button type="button" disabled={loading || saving} onClick={() => void onSave()}>
          {saving ? (
            <>
              <LoaderCircle className="mr-2 size-4 animate-spin" />
              Saving…
            </>
          ) : (
            'Save Feedback Settings'
          )}
        </Button>
      </div>
    </Card>
  )
}
