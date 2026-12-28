import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, CheckCheck, Volume2, VolumeX, ExternalLink } from 'lucide-react'
import { useApp } from '../context/useApp'

function formatAgo(raw) {
  if (!raw) return 'Just now'
  const date = typeof raw?.toDate === 'function' ? raw.toDate() : new Date(raw)
  const ms = date?.getTime?.()
  if (!ms || Number.isNaN(ms)) return 'Just now'
  const diff = Math.max(0, Date.now() - ms)
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function AdminNotificationBell() {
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

  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const handleOpenItem = async (item) => {
    setOpen(false)
    if (markAdminNotificationRead && !item.read) {
      await markAdminNotificationRead(item.id)
    }
    const isRefundAlert =
      item.priority === 'high' || item.eventType === 'refund_required' || item.category === 'refund'
    navigate(item.link || (isRefundAlert ? '/bookings?filter=PendingRefunds' : '/notifications'))
  }

  const sortedNotifications = [...adminNotifications].sort((a, b) => {
    const aHigh = a.priority === 'high' || a.eventType === 'refund_required' || a.category === 'refund'
    const bHigh = b.priority === 'high' || b.eventType === 'refund_required' || b.category === 'refund'
    if (aHigh !== bHigh) return aHigh ? -1 : 1
    const aMs = typeof a.createdAt?.toDate === 'function' ? a.createdAt.toDate().getTime() : 0
    const bMs = typeof b.createdAt?.toDate === 'function' ? b.createdAt.toDate().getTime() : 0
    return bMs - aMs
  })

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        title="Notifications"
        aria-label={`Notifications, ${unreadAdminNotificationsCount} unread`}
      >
        <Bell className="h-5 w-5" />
        {unreadAdminNotificationsCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow">
            {unreadAdminNotificationsCount > 99 ? '99+' : unreadAdminNotificationsCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-12 z-50 w-[360px] max-w-[92vw] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/80">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Admin Alerts</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {unreadAdminNotificationsCount > 0
                  ? `${unreadAdminNotificationsCount} unread`
                  : 'All caught up'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleAdminAlertSound?.()}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                title={adminAlertSoundEnabled ? 'Mute sound alerts' : 'Unmute sound alerts'}
              >
                {adminAlertSoundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              {unreadAdminNotificationsCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAllAdminNotificationsRead?.()}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-orange-600 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-950/40"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Read all
                </button>
              ) : null}
            </div>
          </div>

          {adminNotificationPermission === 'default' ? (
            <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 dark:border-amber-500/30 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                <BellRing className="h-4 w-4 shrink-0" />
                <span>Enable desktop alerts for bookings & KYC.</span>
              </div>
              <button
                type="button"
                onClick={() => void enableAdminPushNotifications?.()}
                className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Enable
              </button>
            </div>
          ) : null}

          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {!sortedNotifications.length ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No admin alerts yet. New bookings, KYC submissions, pause requests, payouts & settlements will appear here.
              </div>
            ) : (
              sortedNotifications.slice(0, 20).map((item) => {
                const isHighAlert =
                  item.priority === 'high' ||
                  item.eventType === 'refund_required' ||
                  item.category === 'refund'
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleOpenItem(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                      isHighAlert
                        ? 'bg-red-50/90 hover:bg-red-100/80 dark:bg-red-950/35 dark:hover:bg-red-950/50'
                        : !item.read
                          ? 'bg-orange-50/50 dark:bg-orange-950/20'
                          : ''
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        isHighAlert
                          ? 'bg-red-600'
                          : !item.read
                            ? 'bg-orange-600'
                            : 'bg-transparent'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {isHighAlert ? (
                            <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white">
                              HIGH ALERT
                            </span>
                          ) : null}
                          <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {item.title || 'Alert'}
                          </p>
                        </div>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {formatAgo(item.createdAt)}
                        </span>
                      </div>
                      {item.body ? (
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                          {item.body}
                        </p>
                      ) : null}
                    </div>
                  </button>
                )
              })
            )}
          </div>

          <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                navigate('/notifications')
              }}
              className="flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-orange-600 hover:text-orange-700 dark:text-orange-400"
            >
              <span>Open Notifications Center</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
