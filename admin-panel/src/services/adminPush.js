import { getApps } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging'

const DEFAULT_API_ORIGIN = 'https://www.repairseries.in'

export function resolveWebsiteApiOrigin() {
  const fromEnv =
    import.meta.env.VITE_WEBSITE_API_ORIGIN ||
    import.meta.env.VITE_WEBSITE_ORIGIN ||
    import.meta.env.VITE_API_URL ||
    ''
  const trimmed = String(fromEnv).trim().replace(/\/+$/, '')
  if (trimmed) return trimmed
  if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
    return 'http://localhost:3000'
  }
  return DEFAULT_API_ORIGIN
}

let audioUnlocked = false
let audioUnlockListenerAttached = false

export function setupAdminAudioUnlock() {
  if (typeof window === 'undefined' || audioUnlockListenerAttached) return
  audioUnlockListenerAttached = true

  const unlock = () => {
    if (audioUnlocked) return
    audioUnlocked = true
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (Ctx) {
        const ctx = new Ctx()
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => undefined)
        }
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        gain.gain.value = 0.0001
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start()
        osc.stop(ctx.currentTime + 0.01)
      }
      const audio = new Audio('/sounds/notification.mp3')
      audio.volume = 0.01
      const p = audio.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audio.pause()
          audio.currentTime = 0
        }).catch(() => undefined)
      }
    } catch {
      // ignore
    }
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }

  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('keydown', unlock, { passive: true })
}

export function playFallbackAdminChime() {
  if (typeof window === 'undefined') return
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const now = ctx.currentTime
    ;[784, 987.77, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + idx * 0.08)
      gain.gain.setValueAtTime(0.09, now + idx * 0.08)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.08)
      osc.stop(now + idx * 0.08 + 0.23)
    })
  } catch {
    // ignore
  }
}

export function getAdminNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export async function showAdminBrowserNotification({ title, body, link = '/notifications', tag }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return
  if (Notification.permission !== 'granted') return

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js')
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/favicon.ico',
          tag: tag || `admin-${Date.now()}`,
          requireInteraction: true,
          data: { link },
        })
        return
      }
    }
  } catch {
    // fallback
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/favicon.ico',
      tag: tag || `admin-${Date.now()}`,
    })
    n.onclick = () => {
      window.focus()
      if (link) window.location.hash ? (window.location.href = link) : (window.location.pathname = link)
      n.close()
    }
  } catch {
    // ignore
  }
}

export async function registerAdminWebPush({ promptPermission = false } = {}) {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, status: 'unsupported' }
  }

  let permission = Notification.permission
  if (permission === 'default' && promptPermission) {
    permission = await Notification.requestPermission().catch(() => 'denied')
  }
  if (permission !== 'granted') {
    return { ok: false, status: permission }
  }

  const vapidKey = String(import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim()
  if (!vapidKey) {
    return { ok: false, status: 'vapid_missing' }
  }

  try {
    const app = getApps()[0]
    if (!app) return { ok: false, status: 'firebase_missing' }
    const user = getAuth(app).currentUser
    if (!user) return { ok: false, status: 'unauthenticated' }

    const supported = await isSupported().catch(() => false)
    if (!supported) return { ok: false, status: 'unsupported' }

    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js')
    const messaging = getMessaging(app)
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: reg,
    })
    if (!token) return { ok: false, status: 'error' }

    const idToken = await user.getIdToken()
    const res = await fetch(`${resolveWebsiteApiOrigin()}/api/notifications/register-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        token,
        tokenType: 'fcm',
        role: 'admin',
        platform: 'web-admin',
        permission: 'granted',
      }),
    })
    return { ok: res.ok, status: res.ok ? 'granted' : 'backend_error', token }
  } catch (err) {
    console.warn('[admin-push] failed:', err)
    return { ok: false, status: 'error' }
  }
}

export async function subscribeAdminForegroundPush(onPayload) {
  try {
    const app = getApps()[0]
    if (!app) return () => {}
    const supported = await isSupported().catch(() => false)
    if (!supported) return () => {}
    const messaging = getMessaging(app)
    return onMessage(messaging, (payload) => {
      onPayload({
        title: payload.notification?.title || payload.data?.title || 'Repair Series Admin Alert',
        body: payload.notification?.body || payload.data?.body || '',
        link: payload.data?.link || '/notifications',
        data: payload.data || {},
      })
    })
  } catch {
    return () => {}
  }
}

export async function sendAdminBroadcastRequest({
  broadcastId,
  title,
  body,
  segmentNote,
  audience = 'all',
}) {
  const app = getApps()[0]
  const user = app ? getAuth(app).currentUser : null
  if (!user) throw new Error('Admin session required to dispatch broadcast.')
  const idToken = await user.getIdToken()
  const res = await fetch(`${resolveWebsiteApiOrigin()}/api/notifications/broadcast`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      broadcastId,
      title,
      body,
      segmentNote,
      audience,
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(json?.error || `Broadcast API error (${res.status})`)
  }
  return json
}
