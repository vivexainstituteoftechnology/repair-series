/**
 * Custom MP3 alerts (place files under `public/sounds/`).
 * Default: `/sounds/notification.mp3` (override with env).
 *
 * Optional `.env.local`:
 *   VITE_SOUND_NEW_BOOKING=/sounds/booking-new.mp3
 *
 * Dedupe / “play once per event” is handled in AppContext via soundDedupe keys.
 * Browsers may block audio until a user gesture (e.g. login); preload runs after session.
 */

const base = import.meta.env.BASE_URL || '/'
const normalizedBase = base.endsWith('/') ? base : `${base}/`
const DEFAULT_MP3 = `${normalizedBase}sounds/notification.mp3`

export const SOUND_URL_NEW_BOOKING =
  import.meta.env.VITE_SOUND_NEW_BOOKING?.trim() || DEFAULT_MP3

/** @type {Map<string, HTMLAudioElement>} */
const audioPool = new Map()

function getOrCreateAudio(src) {
  if (typeof window === 'undefined') return null
  let el = audioPool.get(src)
  if (!el) {
    el = new Audio(src)
    el.preload = 'auto'
    el.loop = false
    audioPool.set(src, el)
  }
  return el
}

function playMp3Once(src) {
  const audio = getOrCreateAudio(src)
  if (!audio) return
  try {
    audio.loop = false
    audio.pause()
    audio.currentTime = 0
    const p = audio.play()
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        console.warn('[alertSounds] Could not play', src, err?.message || err)
      })
    }
  } catch (e) {
    console.warn('[alertSounds]', e)
  }
}

/** Preload after login to reduce first-play delay. */
export function preloadAlertSounds() {
  try {
    getOrCreateAudio(SOUND_URL_NEW_BOOKING)?.load()
  } catch {
    // ignore
  }
}

/** New booking (status New) — custom MP3 */
export function playNewBookingSiren() {
  playMp3Once(SOUND_URL_NEW_BOOKING)
}

/**
 * Urgent high-alert chime for pending refunds (Web Audio double-tone + MP3 fallback).
 * Works reliably even without a separate custom MP3 file.
 */
export function playUrgentRefundAlert() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (AudioCtx) {
      const ctx = new AudioCtx()
      const playTone = (freq, startOffset, duration) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset)
        gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset)
        gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + startOffset + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + startOffset)
        osc.stop(ctx.currentTime + startOffset + duration)
      }
      playTone(880, 0, 0.18)
      playTone(1175, 0.22, 0.22)
      playTone(880, 0.5, 0.18)
      playTone(1175, 0.72, 0.28)
      setTimeout(() => {
        ctx.close?.().catch(() => {})
      }, 1500)
      return
    }
  } catch {
    // Fallback to MP3 below
  }
  playMp3Once(SOUND_URL_NEW_BOOKING)
}
