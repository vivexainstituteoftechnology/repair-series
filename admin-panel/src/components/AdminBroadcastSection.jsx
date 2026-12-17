import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, CheckCheck, Send, Volume2, VolumeX } from 'lucide-react'
import { Badge, Button, Card, Field, Input, Select, Textarea } from './ui'
import { useApp } from '../context/useApp'
import { sendAdminBroadcastRequest } from '../services/adminPush'
import { toast } from 'sonner'

export function AdminBroadcastSection() {
  const navigate = useNavigate()
  const {
    adminNotifications = [],
    unreadAdminNotificationsCount = 0,
    markAdminNotificationRead,
    markAllAdminNotificationsRead,
    adminAlertSoundEnabled = true,
    toggleAdminAlertSound,
    adminNotificationPermission = 'default',
    enableAdminPushNotifications,
  } = useApp()

  const [form, setForm] = useState({
    title: '',
    body: '',
    segmentNote: '',
    audience: 'all',
  })
  const [sending, setSending] = useState(false)
  const [lastResult, setLastResult] = useState(null)

  const handleDispatchBroadcast = async (e) => {
    e.preventDefault()
    if (!form.title.trim() || !form.body.trim()) {
      toast.error('Enter broadcast title and message body.')
      return
    }
    setSending(true)
    setLastResult(null)
    try {
      const res = await sendAdminBroadcastRequest({
        title: form.title.trim(),
        body: form.body.trim(),
        segmentNote: form.segmentNote.trim(),
        audience: form.audience,
      })
      setLastResult(res?.stats || {})
      setForm({ title: '', body: '', segmentNote: '', audience: form.audience })
      toast.success(
        `Broadcast sent to ${res?.stats?.recipients || 0} recipients (${(res?.stats?.fcmSent || 0) + (res?.stats?.expoSent || 0)} pushes delivered).`,
      )
    } catch (err) {
      toast.error(err?.message || 'Failed to dispatch broadcast.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Admin Live Inbox ({unreadAdminNotificationsCount} unread)
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
              Real-time alerts for new bookings, partner KYC submissions, pause/add-on requests, payouts, and cash settlements.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => toggleAdminAlertSound?.()}
              className="gap-1.5"
            >
              {adminAlertSoundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              {adminAlertSoundEnabled ? 'Sound On' : 'Muted'}
            </Button>
            {adminNotificationPermission !== 'granted' && adminNotificationPermission !== 'unsupported' ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void enableAdminPushNotifications?.()}
                className="gap-1.5"
              >
                <BellRing className="h-4 w-4" />
                Enable Desktop Alerts
              </Button>
            ) : null}
            {unreadAdminNotificationsCount > 0 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void markAllAdminNotificationsRead?.()}
                className="gap-1.5"
              >
                <CheckCheck className="h-4 w-4" />
                Mark All Read
              </Button>
            ) : null}
          </div>
        </div>

        {!adminNotifications.length ? (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300">
            <Bell className="h-4 w-4 shrink-0 text-slate-400" />
            <span>No admin alerts recorded yet.</span>
          </div>
        ) : (
          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
            {adminNotifications.slice(0, 30).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={async () => {
                  if (!item.read) await markAdminNotificationRead?.(item.id)
                  if (item.link && item.link !== '/notifications') {
                    navigate(item.link)
                  }
                }}
                className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                  !item.read
                    ? 'border-orange-200 bg-orange-50/50 dark:border-orange-500/30 dark:bg-orange-950/20'
                    : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {!item.read ? <span className="h-2 w-2 rounded-full bg-orange-600" /> : null}
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title || 'Alert'}</p>
                  </div>
                  {item.body ? (
                    <p className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">{item.body}</p>
                  ) : null}
                </div>
                <Badge tone={item.read ? 'neutral' : 'warning'}>{item.category || 'system'}</Badge>
              </button>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-4 p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Send Push Broadcast</h2>
          <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">
            Delivers push notifications &amp; in-app inbox messages immediately to customers and/or partners via{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
              /api/notifications/broadcast
            </code>.
          </p>
        </div>

        <form className="space-y-4" onSubmit={handleDispatchBroadcast}>
          <Field label="Target Audience">
            <Select
              value={form.audience}
              onChange={(e) => setForm((c) => ({ ...c, audience: e.target.value }))}
            >
              <option value="all">All Customers &amp; Partners</option>
              <option value="customers">Customers Only</option>
              <option value="partners">Partners Only</option>
            </Select>
          </Field>
          <Field label="Title">
            <Input
              value={form.title}
              onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))}
              placeholder="Announcement title"
              required
            />
          </Field>
          <Field label="Body">
            <Textarea
              value={form.body}
              onChange={(e) => setForm((c) => ({ ...c, body: e.target.value }))}
              placeholder="Message body"
              required
            />
          </Field>
          <Field label="Segment note (optional)">
            <Input
              value={form.segmentNote}
              onChange={(e) => setForm((c) => ({ ...c, segmentNote: e.target.value }))}
              placeholder="e.g. Weekend discount campaign"
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={sending} className="gap-1.5">
              <Send className="h-4 w-4" />
              {sending ? 'Sending Broadcast…' : 'Send Push Broadcast'}
            </Button>
            {lastResult ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Sent to {lastResult.recipients || 0} accounts · {lastResult.tokensTargeted || 0} tokens ·{' '}
                {(lastResult.fcmSent || 0) + (lastResult.expoSent || 0)} delivered
              </span>
            ) : null}
          </div>
        </form>
      </Card>
    </div>
  )
}
