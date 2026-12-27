import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addDoc,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { CheckCircle2, LoaderCircle, MessageSquare, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Button, PageHeader } from '../components/ui'
import { auth, db } from '../firebase/config'
import { websiteApiUrl } from '../services/websiteOrigin'
import { useApp } from '../context/useApp'

function isPermissionDenied(err) {
  const code = String(err?.code || '').toLowerCase()
  const msg = String(err?.message || '').toLowerCase()
  return code.includes('permission-denied') || msg.includes('insufficient permissions')
}

export function SupportChatPage() {
  const { session } = useApp()
  const [conversations, setConversations] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState('')
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [useApiFallback, setUseApiFallback] = useState(false)
  const endRef = useRef(null)

  const authedFetch = useCallback(async (path, init = {}) => {
    const user = auth?.currentUser
    if (!user) throw new Error('Sign in as admin first.')
    const token = await user.getIdToken()
    const res = await fetch(websiteApiUrl(path), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
    return data
  }, [])

  const loadInboxViaApi = useCallback(async () => {
    const data = await authedFetch('/api/support-chat/messages?mode=inbox')
    setConversations(Array.isArray(data.conversations) ? data.conversations : [])
    setLoading(false)
  }, [authedFetch])

  const loadMessagesViaApi = useCallback(
    async (convId) => {
      if (!convId) return
      const data = await authedFetch(`/api/support-chat/messages?convId=${encodeURIComponent(convId)}`)
      setMessages(Array.isArray(data.messages) ? data.messages : [])
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60)
    },
    [authedFetch],
  )

  useEffect(() => {
    let cancelled = false
    let pollTimer = null
    if (useApiFallback || !db) {
      void loadInboxViaApi().catch(() => setLoading(false))
      pollTimer = window.setInterval(() => {
        if (!cancelled) void loadInboxViaApi().catch(() => {})
      }, 5000)
      return () => {
        cancelled = true
        if (pollTimer) window.clearInterval(pollTimer)
      }
    }

    const q = query(collection(db, 'supportConversations'), orderBy('lastMessageAt', 'desc'))
    const unsub = onSnapshot(
      q,
      (snap) => {
        setConversations(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoading(false)
      },
      (err) => {
        if (isPermissionDenied(err)) {
          setUseApiFallback(true)
        } else {
          setLoading(false)
        }
      },
    )
    return () => {
      cancelled = true
      unsub()
      if (pollTimer) window.clearInterval(pollTimer)
    }
  }, [useApiFallback, loadInboxViaApi])

  const filtered = useMemo(() => {
    return conversations.filter((c) => {
      if (filter === 'open') return (c.status || 'open') === 'open'
      if (filter === 'resolved') return c.status === 'resolved'
      if (filter === 'customer') return c.userRole === 'customer' || c.type === 'customer_support'
      if (filter === 'partner') return c.userRole === 'technician' || c.type === 'partner_support'
      if (filter === 'booking') return c.type === 'booking'
      return true
    })
  }, [conversations, filter])

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId],
  )

  useEffect(() => {
    if (!selectedId) {
      setMessages([])
      return undefined
    }
    let cancelled = false
    if (useApiFallback || !db) {
      void loadMessagesViaApi(selectedId).catch(() => {})
      const poll = window.setInterval(() => {
        if (!cancelled) void loadMessagesViaApi(selectedId).catch(() => {})
      }, 4000)
      return () => {
        cancelled = true
        window.clearInterval(poll)
      }
    }

    updateDoc(doc(db, 'supportConversations', selectedId), { unreadByAdmin: 0 }).catch(() => {})
    const mq = query(
      collection(db, 'supportConversations', selectedId, 'messages'),
      orderBy('createdAt', 'asc'),
    )
    const unsub = onSnapshot(
      mq,
      (snap) => {
        setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60)
      },
      (err) => {
        if (isPermissionDenied(err)) setUseApiFallback(true)
      },
    )
    return () => {
      cancelled = true
      unsub()
    }
  }, [selectedId, useApiFallback, loadMessagesViaApi])

  const sendReply = async (e) => {
    e.preventDefault()
    const text = draft.trim().slice(0, 4000)
    if (!text || !selectedId || !session?.uid) return
    setSending(true)
    try {
      if (useApiFallback || !db) {
        await authedFetch('/api/support-chat/messages', {
          method: 'POST',
          body: JSON.stringify({ convId: selectedId, type: 'text', text }),
        })
        await loadMessagesViaApi(selectedId)
      } else {
        await addDoc(collection(db, 'supportConversations', selectedId, 'messages'), {
          senderId: session.uid,
          senderRole: 'admin',
          type: 'text',
          text,
          readBy: [session.uid],
          createdAt: serverTimestamp(),
        })
        await updateDoc(doc(db, 'supportConversations', selectedId), {
          lastMessageText: text.slice(0, 120),
          lastMessageType: 'text',
          lastMessageAt: serverTimestamp(),
          unreadByUser: increment(1),
          assignedAdminId: session.uid,
          updatedAt: serverTimestamp(),
        })
      }
      setDraft('')
    } catch (err) {
      toast.error(err?.message || 'Could not send reply.')
    } finally {
      setSending(false)
    }
  }

  const toggleStatus = async () => {
    if (!activeConv) return
    const next = activeConv.status === 'resolved' ? 'open' : 'resolved'
    try {
      if (useApiFallback || !db) {
        await authedFetch('/api/support-chat/messages', {
          method: 'POST',
          body: JSON.stringify({ action: 'status', convId: activeConv.id, status: next }),
        })
        await loadInboxViaApi()
      } else {
        await updateDoc(doc(db, 'supportConversations', activeConv.id), {
          status: next,
          updatedAt: serverTimestamp(),
        })
      }
      toast.success(`Marked conversation ${next}.`)
    } catch (err) {
      toast.error(err?.message || 'Could not update status.')
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Help & Support Chat"
        description="Native real-time support & booking conversations stored inside Repair Series Firestore."
      />

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all', label: 'All' },
          { key: 'open', label: 'Open' },
          { key: 'resolved', label: 'Resolved' },
          { key: 'customer', label: 'Customers' },
          { key: 'partner', label: 'Partners' },
          { key: 'booking', label: 'Bookings' },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
              filter === f.key
                ? 'bg-primary-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900 max-h-[650px] overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center p-10 text-sm text-slate-500">
              <LoaderCircle className="mr-2 size-4 animate-spin" />
              Loading inbox…
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              <MessageSquare className="mx-auto mb-2 size-6 text-slate-300" />
              No conversations in this filter.
            </div>
          ) : (
            filtered.map((c) => {
              const active = c.id === selectedId
              const unread = Number(c.unreadByAdmin || 0)
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full border-b border-slate-100 p-4 text-left transition dark:border-slate-800 ${
                    active ? 'bg-primary-50/70 dark:bg-primary-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {c.userName || c.userRole || 'User'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {unread > 0 ? (
                        <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {unread}
                        </span>
                      ) : null}
                      <Badge tone={c.status === 'resolved' ? 'success' : 'warning'}>
                        {c.status === 'resolved' ? 'Resolved' : 'Open'}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                    {c.lastMessageText || `${c.type || 'support'} conversation`}
                  </p>
                </button>
              )
            })
          )}
        </div>

        <div className="lg:col-span-8 flex h-[650px] flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-900">
          {!activeConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-slate-500">
              <MessageSquare className="mb-2 size-8 text-slate-300" />
              Select a conversation on the left to view messages and reply.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {activeConv.userName || 'Conversation'} ({activeConv.type})
                  </p>
                  {activeConv.bookingId ? (
                    <p className="text-xs text-slate-500">Booking: {activeConv.bookingId}</p>
                  ) : null}
                </div>
                <Button type="button" size="sm" variant="secondary" onClick={toggleStatus} className="gap-1.5">
                  <CheckCircle2 className="size-3.5" />
                  {activeConv.status === 'resolved' ? 'Reopen' : 'Mark Resolved'}
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto bg-slate-50/70 p-4 space-y-2.5 dark:bg-slate-950/50">
                {messages.map((m) => {
                  const isAdmin = m.senderRole === 'admin'
                  return (
                    <div key={m.id} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-2xs ${
                          isAdmin
                            ? 'bg-primary-600 text-white rounded-br-sm'
                            : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700'
                        }`}
                      >
                        {!isAdmin ? (
                          <p className="mb-0.5 text-[10px] font-bold uppercase text-slate-400">
                            {m.senderRole}
                          </p>
                        ) : null}
                        {m.type === 'image' && m.imageUrl ? (
                          <img src={m.imageUrl} alt="Chat attachment" className="max-h-60 rounded-xl object-cover" />
                        ) : (
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                        )}
                      </div>
                    </div>
                  )
                })}
                <div ref={endRef} />
              </div>

              <form onSubmit={sendReply} className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={4000}
                  placeholder="Write a reply…"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-primary-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <Button type="submit" disabled={sending || !draft.trim()} className="gap-1.5">
                  {sending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
