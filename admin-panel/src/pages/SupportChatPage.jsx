import { useEffect, useState } from 'react'
import { ExternalLink, LoaderCircle, MessageSquare, RefreshCw, ShieldAlert } from 'lucide-react'
import { getAdminChatSession } from '../services/websiteApi'
import { PageHeader } from '../components/ui'

export function SupportChatPage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [iframeUrl, setIframeUrl] = useState('')
  const [externalUrl, setExternalUrl] = useState('')

  const connect = async () => {
    setLoading(true)
    setError('')
    try {
      const session = await getAdminChatSession()
      if (!session?.chatOrigin || !session?.assertion) {
        throw new Error('Chat Platform URL or CHAT_INTEGRATION_SECRET is not configured.')
      }
      const qs = new URLSearchParams({
        sso: session.assertion,
        scope: 'support_console',
      })
      const base = String(session.chatOrigin).replace(/\/$/, '')
      setIframeUrl(`${base}/support?${qs.toString()}&embedded=1`)
      setExternalUrl(`${base}/support?${qs.toString()}`)
    } catch (err) {
      setError(
        err?.message ||
          'Chat & Support Console is not configured yet. Set CHAT_API_URL and CHAT_INTEGRATION_SECRET on the backend.',
      )
      setIframeUrl('')
      setExternalUrl('')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void connect()
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support & Chat Console"
        description="Live customer support tickets, partner support desk, and booking conversation moderation."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void connect()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="size-3.5" />
              Reconnect
            </button>
            {externalUrl ? (
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C45508] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#9A4206]"
              >
                <ExternalLink className="size-3.5" />
                Open Full Console
              </a>
            ) : null}
          </div>
        }
      />

      {loading ? (
        <div className="flex h-[520px] items-center justify-center rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
            <LoaderCircle className="size-5 animate-spin text-[#C45508]" />
            <span>Authenticating Support Console session...</span>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-amber-200 bg-amber-50/70 p-8 text-center dark:border-amber-500/20 dark:bg-amber-500/10">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            <ShieldAlert className="size-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Chat &amp; Support Platform Setup Pending
          </h3>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600 dark:text-slate-300">{error}</p>
          <p className="mt-4 text-xs text-slate-500">
            Once `chat-platform/` is deployed and `CHAT_API_URL` + `CHAT_INTEGRATION_SECRET` are set on the website backend, live customer and partner tickets appear here automatically.
          </p>
        </div>
      ) : iframeUrl ? (
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800">
          <iframe
            src={iframeUrl}
            title="Repair Series Support Console"
            className="h-[720px] w-full border-0"
            allow="microphone; camera; geolocation"
          />
        </div>
      ) : (
        <div className="flex h-64 items-center justify-center rounded-3xl border border-dashed border-slate-200 text-sm text-slate-500">
          <MessageSquare className="mr-2 size-4" />
          Ready to connect
        </div>
      )}
    </div>
  )
}
