import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore'
import { db, isFirebaseConfigured } from '../firebase/config'
import { SCHED_DAY_START_HOUR } from '../utils/technicianSlots'

const ensureDb = () => {
  if (!isFirebaseConfigured || !db) throw new Error('Firebase is not configured.')
}

function doBufferedWindowsConflict(reqStartMin, reqEndMin, reqBufMin, exStartMin, exEndMin, exBufMin) {
  const rBuf = Math.max(0, Number(reqBufMin) || 0)
  const eBuf = Math.max(0, Number(exBufMin) || 0)
  return reqStartMin < exEndMin + eBuf && reqEndMin + rBuf > exStartMin
}

function doesBusyDocBlockWindow(data, ignoreBookingId, windowOpts) {
  if (!data || String(data?.status || '').toLowerCase() !== 'busy') return false
  const ignoreId = ignoreBookingId ? String(ignoreBookingId).trim() : ''
  const reqStart = windowOpts?.startMin
  const reqEnd = windowOpts?.endMin
  const reqBuf = Math.max(0, Number(windowOpts?.travelBufferMinutes ?? 0) || 0)
  const hasReqWindow =
    reqStart != null && reqEnd != null && Number.isFinite(reqStart) && Number.isFinite(reqEnd)

  const windows = Array.isArray(data.bookedWindows) ? data.bookedWindows : []
  if (windows.length > 0 && hasReqWindow) {
    return windows.some((w) => {
      if (!w || typeof w !== 'object') return false
      const wBid = String(w.bookingId ?? '').trim()
      if (ignoreId && wBid === ignoreId) return false
      const ws = Number(w.startMin)
      const we = Number(w.endMin)
      if (!Number.isFinite(ws) || !Number.isFinite(we)) return true
      const wBuf =
        w.bufferMinutes != null && Number.isFinite(Number(w.bufferMinutes))
          ? Number(w.bufferMinutes)
          : reqBuf
      return doBufferedWindowsConflict(reqStart, reqEnd, reqBuf, ws, we, wBuf)
    })
  }

  const bid = String(data.bookingId || '').trim()
  if (ignoreId && bid === ignoreId) return false
  if (hasReqWindow && Number.isFinite(Number(data.slotIndex))) {
    const slotStart = (SCHED_DAY_START_HOUR + Number(data.slotIndex) - 1) * 60
    const isManual =
      !bid &&
      (String(data.source || '') === 'partner_calendar' ||
        String(data.reason || '') !== 'booking')
    if (isManual) {
      return reqStart < slotStart + 60 && reqEnd > slotStart
    }
    return doBufferedWindowsConflict(reqStart, reqEnd, reqBuf, slotStart, slotStart + 60, reqBuf)
  }
  return true
}

/**
 * Interval-aware availability verification for a technician's slots on `descriptors[0].dateKey`.
 * @param {import('../utils/technicianSlots.js').SlotDescriptor[]} descriptors
 * @param {string | null} [ignoreBookingId]
 * @param {{ startMin?: number, endMin?: number, travelBufferMinutes?: number } | null} [windowOpts]
 */
export async function verifyBusySlotsFree(
  technicianId,
  descriptors,
  ignoreBookingId = null,
  windowOpts = null,
) {
  ensureDb()
  if (!descriptors?.length) return { ok: true }
  const dateKey = descriptors[0].dateKey
  const daySnap = await getDocs(
    query(collection(db, 'technicians', technicianId, 'busySlots'), where('date', '==', dateKey)),
  )
  const byDocId = new Map()
  daySnap.forEach((s) => byDocId.set(s.id, s.data()))

  if (windowOpts?.startMin != null && windowOpts?.endMin != null) {
    for (const s of daySnap.docs) {
      const data = s.data()
      if (doesBusyDocBlockWindow(data, ignoreBookingId, windowOpts)) {
        return {
          ok: false,
          slot: descriptors[0],
          message: `Overlaps existing busy window in ${data.slot || s.id}.`,
        }
      }
    }
    return { ok: true }
  }

  for (const d of descriptors) {
    const data = byDocId.get(d.slotDocId)
    if (!data) continue
    if (doesBusyDocBlockWindow(data, ignoreBookingId, windowOpts)) {
      return { ok: false, slot: d, message: `Slot ${d.slotLabel} is already busy.` }
    }
  }
  return { ok: true }
}

/**
 * Atomic interval-aware reservation preserving sibling non-overlapping `bookedWindows`.
 */
export async function reserveBusySlotsForBooking(
  technicianId,
  bookingId,
  descriptors,
  reason = 'booking',
  windowOpts = null,
) {
  ensureDb()
  const bid = String(bookingId)
  const reqStart = windowOpts?.startMin
  const reqEnd = windowOpts?.endMin
  const reqDur = windowOpts?.durationMinutes
  const reqBuf = Math.max(0, Number(windowOpts?.travelBufferMinutes ?? 0) || 0)
  const hasReqWindow =
    reqStart != null && reqEnd != null && Number.isFinite(reqStart) && Number.isFinite(reqEnd) && reqEnd > reqStart

  await runTransaction(db, async (tx) => {
    const snaps = await Promise.all(
      descriptors.map((d) =>
        tx.get(doc(db, 'technicians', technicianId, 'busySlots', d.slotDocId)),
      ),
    )
    for (let i = 0; i < descriptors.length; i++) {
      const d = descriptors[i]
      const snap = snaps[i]
      if (snap.exists() && doesBusyDocBlockWindow(snap.data(), bid, windowOpts)) {
        throw new Error(`Slot ${d.slotLabel} is not available for this technician.`)
      }
    }
    for (let i = 0; i < descriptors.length; i++) {
      const d = descriptors[i]
      const snap = snaps[i]
      const existingData = snap.exists() ? snap.data() : undefined
      const prevWindows = Array.isArray(existingData?.bookedWindows)
        ? existingData.bookedWindows.filter((w) => String(w?.bookingId || '').trim() !== bid)
        : []
      const nextWindows = hasReqWindow
        ? [
            ...prevWindows,
            {
              bookingId: bid,
              startMin: Number(reqStart),
              endMin: Number(reqEnd),
              ...(Number.isFinite(Number(reqDur)) ? { durationMinutes: Number(reqDur) } : {}),
              ...(reqBuf > 0 ? { bufferMinutes: reqBuf } : {}),
            },
          ]
        : prevWindows
      const ref = doc(db, 'technicians', technicianId, 'busySlots', d.slotDocId)
      tx.set(ref, {
        date: d.dateKey,
        slot: d.slotLabel,
        slotIndex: d.slotIndex,
        status: 'busy',
        reason,
        bookingId: bid,
        ...(nextWindows.length > 0 ? { bookedWindows: nextWindows } : {}),
        createdAt: serverTimestamp(),
      })
    }
  })
}

export async function releaseBusySlotsForBooking(technicianId, bookingId, opts = null) {
  if (!technicianId || !bookingId) return
  ensureDb()
  const bid = String(bookingId).trim()
  const docRefs = new Map()
  const byBidSnap = await getDocs(
    query(collection(db, 'technicians', technicianId, 'busySlots'), where('bookingId', '==', bid)),
  )
  byBidSnap.forEach((d) => docRefs.set(d.id, d.ref))
  if (opts?.dateKey) {
    const byDateSnap = await getDocs(
      query(
        collection(db, 'technicians', technicianId, 'busySlots'),
        where('date', '==', String(opts.dateKey)),
      ),
    )
    byDateSnap.forEach((d) => docRefs.set(d.id, d.ref))
  }
  for (const ref of docRefs.values()) {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      if (!snap.exists()) return
      const data = snap.data() || {}
      const windows = Array.isArray(data.bookedWindows) ? data.bookedWindows : []
      if (windows.length > 0) {
        const remaining = windows.filter((w) => String(w?.bookingId || '').trim() !== bid)
        if (remaining.length === windows.length && String(data.bookingId || '').trim() !== bid) {
          return
        }
        if (remaining.length > 0) {
          tx.update(ref, {
            bookingId: String(remaining[0]?.bookingId || '').trim(),
            bookedWindows: remaining,
          })
        } else {
          tx.delete(ref)
        }
        return
      }
      if (String(data.bookingId || '').trim() === bid) {
        tx.delete(ref)
      }
    })
  }
}

export function subscribeTechnicianBusySlots(technicianId, onData, onError) {
  ensureDb()
  return onSnapshot(
    collection(db, 'technicians', technicianId, 'busySlots'),
    (snapshot) => {
      const rows = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      onData(rows, snapshot.docChanges())
    },
    onError,
  )
}
