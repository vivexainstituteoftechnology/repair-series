import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button, Card, Field, Input, Modal, PageHeader, SearchInput, Select, Textarea, Badge } from '../components/ui'
import { useApp } from '../context/useApp'
import { exportRows } from '../services/csv'
import {
  getStoredBookingTotalAmount,
  getStoredBookingTotalDeduction,
  getStoredTechnicianPayout,
} from '../utils/bookingStoredAmounts'
import { computeFinanceBreakdown } from '../utils/bookingFinance'
import {
  currency,
  formatDateTime,
  getBookingApprovedAddOns,
  getBookingBaseAmount,
  getBookingPendingAddOns,
  getBookingVisitingCharge,
  normalizeBookingAddOnServices,
  formatSkillsDisplay,
} from '../utils/helpers'
import {
  addressToFormString,
  bookingAddressSearchText,
  formatBookingAddressForDisplay,
  formatBookingAddressShort,
  normalizeBookingAddressForStorage,
} from '../utils/bookingAddress'
import { ROLES } from '../utils/rbac'
import { verifyBusySlotsFree } from '../services/technicianBusySlots'
import { getIndiaBookingTimeWindow } from '../utils/technicianSlots'
import { geocodeAddressString } from '../services/geocode'
import { getBookingLatLng, getTechnicianLatLng, haversineDistanceKm, parseCoord, parseCoordLng } from '../utils/geo'
import { isTechnicianAssignable } from '../utils/technicianVerification'
import { BookingWorkProofSection } from '../components/BookingWorkProofSection'
import { downloadInvoicePdf, regenerateInvoice, resendInvoiceEmail } from '../services/invoiceFunctions'
import { generateStartFallbackCode, grantHoldPolicyException, processBookingRefund, processBulkBookingRefund } from '../services/websiteApi'
import { mergeVariationsList } from '../utils/catalogHierarchy'

async function openBookingInvoicePdf(booking) {
  const stored = String(booking?.invoicePdfUrl || '').trim()
  if (/res\.cloudinary\.com/i.test(stored)) {
    window.open(stored, '_blank', 'noopener,noreferrer')
    return stored
  }
  await downloadInvoicePdf({
    bookingId: booking.id,
    fileName: booking.invoiceNumber ? `${booking.invoiceNumber}.pdf` : undefined,
  })
  return stored
}
import {
  DEFAULT_SCHEDULING_SETTINGS,
  subscribeSchedulingSettings,
} from '../services/schedulingSettings'

const statusPriority = {
  New: 1,
  Assigned: 2,
  Pending: 2,
  InProgress: 3,
  Started: 3,
  Paused: 3,
  Completed: 5,
  Cancelled: 6,
  Canceled: 6,
}

function bookingStatusTone(status) {
  const s = String(status || '')
  if (s === 'Completed') return 'success'
  if (s === 'Assigned' || s === 'InProgress' || s === 'Started') return 'info'
  if (s === 'Paused' || s === 'Pending') return 'warning'
  if (s === 'Cancelled' || s === 'Canceled') return 'danger'
  return 'warning'
}

function bookingListTitle(booking) {
  return String(booking.bookingCode || booking.id || 'Booking').trim()
}

function toDateTimeLocal(ts) {
  const d = ts?.toDate?.() ? ts.toDate() : ts instanceof Date ? ts : ts ? new Date(ts) : null
  if (!d || Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function getTechnicianRankingScore(technician) {
  const n = Number(
    technician?.rankingScore ?? technician?.performanceScore ?? technician?.score ?? technician?.totalScore,
  )
  return Number.isFinite(n) ? n : 0
}

function technicianDistanceKm(technician, bookingLatLng) {
  const { lat: tLat, lng: tLng } = getTechnicianLatLng(technician)
  const { lat: bLat, lng: bLng } = bookingLatLng || {}
  if (tLat == null || tLng == null || bLat == null || bLng == null) return null
  return haversineDistanceKm(tLat, tLng, bLat, bLng)
}

function isCancellableStatus(status) {
  const s = String(status || '').toLowerCase().replace(/\s+/g, '')
  return !['completed', 'cancelled', 'canceled'].includes(s)
}

function isBookingCancelled(booking) {
  const s = String(booking?.status || '').toLowerCase().replace(/\s+/g, '')
  const lc = String(booking?.lifecycleStatus || '').toUpperCase()
  return s === 'cancelled' || s === 'canceled' || lc === 'CANCELLED'
}

function getCancellationMeta(booking) {
  const history = Array.isArray(booking?.cancellationHistory) ? booking.cancellationHistory : []
  const last = booking?.lastPartnerCancellation || (history.length ? history[history.length - 1] : null)
  const rawBy = String(booking?.cancelledBy || booking?.cancelledByRole || last?.cancelledBy || '').toLowerCase()
  const initiator = rawBy.includes('partner') || rawBy.includes('tech')
    ? 'Partner'
    : rawBy.includes('customer') || rawBy.includes('user')
      ? 'Customer'
      : rawBy.includes('admin')
        ? 'Admin'
        : isBookingCancelled(booking)
          ? 'Unknown'
          : ''
  const reason =
    booking?.cancellationReason ||
    booking?.cancelReason ||
    last?.reasonDisplay ||
    last?.reason ||
    ''
  const ts =
    booking?.cancelledAt?.toDate?.() ||
    booking?.cancelledAt ||
    last?.cancelledAt ||
    null
  return { initiator, reason, ts, history, hasPartnerCancel: Boolean(booking?.lastPartnerCancellation || (Array.isArray(booking?.cancelledPartnerIds) && booking.cancelledPartnerIds.length > 0)) }
}

const MAX_HOLD_HOURS_ADMIN = 48

function getOverdueHoldHours(booking, nowMs = Date.now()) {
  if (!booking) return 0
  if (booking.holdPolicyOverride === true) return 0
  const excRaw = booking.holdPolicyExceptionUntil
  const excMs = excRaw?.toDate?.()?.getTime?.() || (typeof excRaw === 'string' ? Date.parse(excRaw) : 0)
  if (excMs && excMs > nowMs) return 0
  const s = String(booking.status || '').toLowerCase().replace(/\s+/g, '')
  const lc = String(booking.lifecycleStatus || '').toUpperCase()
  if (['completed', 'cancelled', 'canceled', 'visitonly'].includes(s) || ['COMPLETED', 'CANCELLED', 'VISIT_ONLY'].includes(lc)) {
    return 0
  }
  const active =
    ['inprogress', 'started', 'paused'].includes(s) ||
    ['JOB_STARTED', 'DIAGNOSIS', 'ADDITIONAL_APPROVAL', 'WORK_IN_PROGRESS', 'JOB_PAUSE_REQUESTED', 'JOB_PAUSED', 'WORK_COMPLETED', 'PAYMENT_PENDING'].includes(lc)
  if (!active) return 0
  const toMs = (v) => {
    if (!v) return 0
    if (typeof v === 'number' && Number.isFinite(v)) return v
    if (typeof v === 'string') {
      const m = Date.parse(v)
      return Number.isFinite(m) ? m : 0
    }
    if (typeof v?.toMillis === 'function') return v.toMillis()
    if (typeof v?.toDate === 'function') return v.toDate().getTime()
    if (v?.seconds) return Number(v.seconds) * 1000
    return 0
  }
  const startMs =
    toMs(booking.jobStartedAt) ||
    toMs(booking.currentPause?.pausedAt) ||
    toMs(booking.pausedAt) ||
    toMs(booking.updatedAt) ||
    toMs(booking.createdAt)
  if (!startMs) return 0
  const hours = Math.floor((nowMs - startMs) / (60 * 60 * 1000))
  return hours > MAX_HOLD_HOURS_ADMIN ? hours : 0
}

function canUnassignStatus(status) {
  const s = String(status || '').toLowerCase().replace(/\s+/g, '')
  return ['new', 'assigned', 'pending'].includes(s)
}

function AddonServicesList({ addOns }) {
  if (!addOns.length) {
    return <p className="text-sm font-medium text-slate-600 dark:text-slate-400">None</p>
  }
  return (
    <ul className="space-y-1.5">
      {addOns.map((a, i) => (
        <li
          key={`${a.serviceName}-${i}-${a.approvalStatus}`}
          className="flex justify-between gap-3 text-sm text-slate-800 dark:text-slate-200"
        >
          <span className="min-w-0 flex-1 truncate">
            <span className="mr-2 rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-800 dark:bg-slate-700 dark:text-slate-200">
              {a.serviceType === 'additional' ? 'Additional' : 'Extra'}
            </span>
            {a.serviceName}
            {a.approvalStatus && a.approvalStatus !== 'approved' ? (
              <Badge tone={a.approvalStatus === 'pending' ? 'warning' : 'neutral'}>
                {a.approvalStatus}
              </Badge>
            ) : null}
          </span>
          <span className="shrink-0 tabular-nums font-semibold text-slate-900 dark:text-white">{currency(a.price)}</span>
        </li>
      ))}
    </ul>
  )
}

function BookingPricingSection({
  booking,
  compact = false,
  showAddOnActions = false,
  onSetAddOnStatus,
  mutatingAddOn = false,
  onResolveApprovalRequest,
  mutatingApprovalRequest = false,
  onResolveExtrasApproval = null,
}) {
  const storedTotal = getStoredBookingTotalAmount(booking)
  const storedDeduction = getStoredBookingTotalDeduction(booking)
  const storedPayout = getStoredTechnicianPayout(booking)
  const approvedNorm = getBookingApprovedAddOns(booking)
  const pendingNorm = getBookingPendingAddOns(booking)
  const baseAmount = getBookingBaseAmount(booking)
  const visiting = getBookingVisitingCharge(booking)
  const baseName = booking.serviceName || 'Base service'
  const variationTitle = String(booking.serviceVariationTitle || '').trim()
  const rawAddOns = Array.isArray(booking.addOnServices) ? booking.addOnServices : []

  const extraApproved = approvedNorm.filter((x) => x.serviceType !== 'additional')
  const additionalApproved = approvedNorm.filter((x) => x.serviceType === 'additional')
  const extraSum = extraApproved.reduce((s, x) => s + x.price, 0)
  const additionalSum = additionalApproved.reduce((s, x) => s + x.price, 0)

  const ar = booking.addOnApprovalRequest
  const batchPending =
    ar &&
    String(ar.status || '').toLowerCase() === 'pending' &&
    Array.isArray(ar.lines) &&
    ar.lines.length > 0

  const extrasReq = booking.extrasApprovalRequest
  const extrasPending = extrasReq && String(extrasReq.status || '').toLowerCase() === 'pending'
  const extrasLines = [
    ...(Array.isArray(extrasReq?.proposedAddOnServices) ? extrasReq.proposedAddOnServices : []),
    ...(Array.isArray(extrasReq?.proposed_add_on_services) ? extrasReq.proposed_add_on_services : []),
    ...(Array.isArray(extrasReq?.proposedAdditionalServices)
      ? extrasReq.proposedAdditionalServices
      : []),
    ...(Array.isArray(extrasReq?.proposed_additional_services)
      ? extrasReq.proposed_additional_services
      : []),
  ]

  const fin = computeFinanceBreakdown(booking)
  const storedCommission = Number(booking.platformFeeAmount)
  const partnerCommission = Number.isFinite(storedCommission) && booking.platformFeeAmount !== ''
    ? storedCommission
    : fin.platformFeeAmount
  const commission = (
    <div className="space-y-2 text-slate-800 dark:text-slate-200">
      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
        Amounts on this booking in Firestore — not recalculated in the admin panel.
      </p>
      <p className="flex justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-300">Service amount</span>
        <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(fin.servicePrice)}</span>
      </p>
      <p className="flex justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-300">Platform &amp; Convenience Fee</span>
        <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(fin.customerConvenienceFee)}</span>
      </p>
      {fin.visitingCharge > 0 ? (
        <p className="flex justify-between text-sm">
          <span className="text-slate-700 dark:text-slate-300">Visiting charge</span>
          <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(fin.visitingCharge)}</span>
        </p>
      ) : null}
      <p className="flex justify-between text-sm font-bold text-slate-900 dark:text-white">
        <span>Customer total</span>
        <span className="tabular-nums text-primary-700 dark:text-primary-300">{currency(storedTotal || fin.finalBookingAmount)}</span>
      </p>
      <p className="flex justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-300">Partner commission ({fin.platformFeePercent}% of service)</span>
        <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(partnerCommission)}</span>
      </p>
      {fin.addedServicesAmount > 0 ? (
        <>
          <p className="flex justify-between text-sm">
            <span className="text-slate-700 dark:text-slate-300">Additional services</span>
            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(fin.addedServicesAmount)}</span>
          </p>
          <p className="flex justify-between text-sm">
            <span className="text-slate-700 dark:text-slate-300">Additional-service commission ({fin.addonFeePercent}%)</span>
            <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(fin.addonFeeAmount)}</span>
          </p>
        </>
      ) : null}
      <p className="flex justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-300">Partner payout</span>
        <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
          {currency(
            booking.economicsSnapshotAt
              ? storedPayout || fin.technicianFinalEarning
              : fin.technicianFinalEarning,
          )}
        </span>
      </p>
      <p className="flex justify-between text-sm">
        <span className="text-slate-700 dark:text-slate-300">Total deduction</span>
        <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
          {currency(storedDeduction)}
        </span>
      </p>
    </div>
  )

  const priceBlockInner = (
    <>
      <p className="mt-1 flex justify-between gap-2 text-slate-900 dark:text-white">
        <span className="min-w-0 truncate font-semibold">{baseName}</span>
        <span className="shrink-0 tabular-nums font-bold text-slate-900 dark:text-white">{currency(baseAmount)}</span>
      </p>
      {variationTitle ? (
        <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
          Selected variation: <span className="font-semibold text-slate-900 dark:text-white">{variationTitle}</span>
        </p>
      ) : null}
      {visiting > 0 ? (
        <p className="mt-1 flex justify-between gap-2 text-sm text-slate-700 dark:text-slate-300">
          <span>Visiting charge</span>
          <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(visiting)}</span>
        </p>
      ) : null}
    </>
  )

  const techExtrasBlock = extrasPending ? (
    <div className="rounded-xl border border-orange-300/80 bg-orange-50/70 p-3 dark:border-orange-500/30 dark:bg-orange-950/25">
      <p className="text-xs font-semibold uppercase tracking-wide text-orange-800 dark:text-orange-200">
        Technician extras (awaiting approval)
      </p>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
        From the technician app (`extrasApprovalRequest`). Approve to apply to the booking total.
      </p>
      <ul className="mt-2 space-y-1.5">
        {extrasLines.length ? (
          extrasLines.map((line, idx) => (
            <li
              key={`extras-${idx}`}
              className="flex justify-between gap-2 text-sm text-slate-800 dark:text-slate-100"
            >
              <span className="min-w-0 truncate">
                {(line.serviceName || line.title || line.name || 'Item').trim()}
              </span>
              <span className="shrink-0 tabular-nums">{currency(line.price)}</span>
            </li>
          ))
        ) : (
          <li className="text-sm text-slate-600 dark:text-slate-300">Pending extras (see booking details / customer app).</li>
        )}
      </ul>
      {extrasReq?.replacementService ? (
        <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
          Replacement service:{' '}
          <span className="font-semibold">
            {extrasReq.replacementService.serviceName || extrasReq.replacementService.serviceId}
          </span>
        </p>
      ) : null}
      {onResolveExtrasApproval ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            className="text-xs"
            disabled={mutatingApprovalRequest}
            onClick={() => onResolveExtrasApproval({ approve: true })}
          >
            Approve extras
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-xs text-red-700 dark:text-red-300"
            disabled={mutatingApprovalRequest}
            onClick={() => onResolveExtrasApproval({ approve: false })}
          >
            Reject extras
          </Button>
        </div>
      ) : null}
    </div>
  ) : null

  const batchApprovalBlock = batchPending ? (
    <div className="rounded-xl border border-violet-300/80 bg-violet-50/70 p-3 dark:border-violet-500/30 dark:bg-violet-950/25">
      <p className="text-xs font-semibold uppercase tracking-wide text-violet-800 dark:text-violet-200">
        Pending customer approval (batch)
      </p>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
        Technician submitted these items for approval. They are not billed until the customer (or an admin below)
        approves.
      </p>
      <ul className="mt-2 space-y-1.5">
        {ar.lines.map((line, idx) => (
          <li key={`batch-${idx}`} className="flex justify-between gap-2 text-sm text-slate-800 dark:text-slate-100">
            <span className="min-w-0">
              <span className="mr-2 rounded bg-violet-200/80 px-1.5 py-0.5 text-[10px] font-bold uppercase text-violet-900 dark:bg-violet-800 dark:text-violet-100">
                {String(line.serviceType || 'extra').toLowerCase() === 'additional' ? 'Additional' : 'Extra'}
              </span>
              {(line.serviceName || line.title || '').trim() || 'Item'}
            </span>
            <span className="shrink-0 tabular-nums">{currency(line.price)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between text-sm font-semibold text-slate-900 dark:text-white">
        <span>Proposed new total</span>
        <span className="tabular-nums text-violet-700 dark:text-violet-300">
          {currency(ar.proposedFinalAmount ?? storedTotal)}
        </span>
      </p>
      {onResolveApprovalRequest ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            className="text-xs"
            disabled={mutatingApprovalRequest}
            onClick={() => onResolveApprovalRequest({ requestId: ar.requestId, approve: true })}
          >
            Approve request
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-xs text-red-700 dark:text-red-300"
            disabled={mutatingApprovalRequest}
            onClick={() => onResolveApprovalRequest({ requestId: ar.requestId, approve: false })}
          >
            Reject request
          </Button>
        </div>
      ) : null}
    </div>
  ) : null

  const addOnSections = (
    <>
      {techExtrasBlock}
      {batchApprovalBlock}
      {(extraSum > 0 || additionalSum > 0) && (
        <div className="grid gap-2 text-xs text-slate-700 dark:text-slate-300">
          {extraSum > 0 ? (
            <p className="flex justify-between">
              <span>Extra services (approved)</span>
              <span className="tabular-nums font-semibold text-slate-900 dark:text-white">{currency(extraSum)}</span>
            </p>
          ) : null}
          {additionalSum > 0 ? (
            <p className="flex justify-between">
              <span>Additional services (approved)</span>
              <span className="tabular-nums font-semibold text-slate-900 dark:text-white">
                {currency(additionalSum)}
              </span>
            </p>
          ) : null}
        </div>
      )}
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
          Add-ons (approved — counted in total)
        </p>
        <div className="mt-1">
          <AddonServicesList addOns={approvedNorm} />
        </div>
      </div>
      {pendingNorm.length > 0 ? (
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
            Legacy line-level pending (per row)
          </p>
          <ul className="mt-1 space-y-2">
            {rawAddOns.map((item, index) => {
              const [norm] = normalizeBookingAddOnServices({ addOnServices: [item] })
              if (!norm || norm.approvalStatus !== 'pending') return null
              return (
                <li
                  key={`pend-${index}`}
                  className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50/70 p-2 dark:border-amber-500/30 dark:bg-amber-950/30 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {norm.serviceName} · {currency(norm.price)}
                  </span>
                  {showAddOnActions && onSetAddOnStatus ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="text-xs"
                        disabled={mutatingAddOn}
                        onClick={() => onSetAddOnStatus(index, 'approved')}
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-xs text-red-700 dark:text-red-300"
                        disabled={mutatingAddOn}
                        onClick={() => onSetAddOnStatus(index, 'rejected')}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </>
  )

  if (compact) {
    return (
      <div className="mt-1 space-y-3 text-sm">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Service & pricing
          </p>
          {priceBlockInner}
        </div>
        {addOnSections}
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 dark:border-blue-500/30 dark:bg-blue-950/30">
          {commission}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
          Service & pricing
        </h4>
        <div className="mt-2">{priceBlockInner}</div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
          Add-ons
        </h4>
        <div className="mt-3 space-y-4">{addOnSections}</div>
      </div>
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-500/30 dark:bg-blue-950/30">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
          Totals (Firestore)
        </h4>
        <div className="mt-3">{commission}</div>
      </div>
    </div>
  )
}

export function BookingsPage() {
  const [schedulingSettings, setSchedulingSettings] = useState(DEFAULT_SCHEDULING_SETTINGS)
  useEffect(() => {
    const unsubscribe = subscribeSchedulingSettings(setSchedulingSettings, () => {})
    return () => unsubscribe?.()
  }, [])

  const {
    bookings,
    customers,
    technicians,
    services,
    categories,
    variations,
    session,
    assignTechnician,
    unassignTechnician,
    rescheduleBooking,
    updateBookingPayment,
    updateBookingStatus,
    createBooking,
    updateBookingAddOnApproval,
    resolveAddOnApprovalRequest,
    resolveExtrasApprovalRequest,
    backfillMissingBookingCoordinates,
    loading,
    mutating,
    rankingSettings,
  } = useApp()
  const [search, setSearch] = useState('')
  const [searchParams] = useSearchParams()
  const [statusFilter, setStatusFilter] = useState(() => {
    const f = searchParams.get('filter')
    return f === 'PendingRefunds' ? 'PendingRefunds' : 'all'
  })
  useEffect(() => {
    const f = searchParams.get('filter')
    if (f === 'PendingRefunds') {
      setStatusFilter('PendingRefunds')
    }
  }, [searchParams])
  const [modalState, setModalState] = useState({ mode: null, booking: null })
  const [selectedTechnician, setSelectedTechnician] = useState('')
  const [rescheduleAt, setRescheduleAt] = useState('')
  const [availability, setAvailability] = useState({ loading: false, busyTechIds: new Set(), error: '' })
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    customerId: '',
    serviceId: '',
    scheduledAt: '',
    address: '',
    latitude: '',
    longitude: '',
    notes: '',
    technicianId: '',
    amount: '',
    variationId: '',
  })
  const [createAvailability, setCreateAvailability] = useState({
    loading: false,
    busyTechIds: new Set(),
    error: '',
  })
  const [fallbackCodeState, setFallbackCodeState] = useState({
    bookingId: null,
    loading: false,
    code: '',
    expiresAt: '',
  })
  const [grantingHoldExc, setGrantingHoldExc] = useState(false)
  const [refundFormOpen, setRefundFormOpen] = useState(false)
  const [refundAmount, setRefundAmount] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [refundBusy, setRefundBusy] = useState(false)
  const [bulkRefundModalOpen, setBulkRefundModalOpen] = useState(false)
  const [bulkRefundReason, setBulkRefundReason] = useState('Admin bulk cancellation refund')
  const [bulkRefundBusy, setBulkRefundBusy] = useState(false)
  const [bulkRefundSummary, setBulkRefundSummary] = useState(null)
  const [bulkRefundTargetIds, setBulkRefundTargetIds] = useState(null)
  const activeModalBookingId = modalState.booking?.id || null
  useEffect(() => {
    setRefundFormOpen(false)
    setRefundAmount('')
    setRefundReason('')
  }, [activeModalBookingId])

  const customerMap = useMemo(
    () => Object.fromEntries(customers.map((customer) => [customer.id, customer])),
    [customers],
  )

  const serviceMap = useMemo(
    () => Object.fromEntries(services.map((service) => [service.id, service])),
    [services],
  )

  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c.name])),
    [categories],
  )

  const assignableRoster = useMemo(() => technicians.filter(isTechnicianAssignable), [technicians])

  const selectedCreateService = createForm.serviceId ? serviceMap[createForm.serviceId] : null

  const cancelledCount = useMemo(
    () => bookings.filter((b) => isBookingCancelled(b)).length,
    [bookings],
  )
  const overdueCount = useMemo(
    () => bookings.filter((b) => getOverdueHoldHours(b) > 0).length,
    [bookings],
  )
  const activeCount = useMemo(
    () =>
      bookings.filter((b) => {
        if (isBookingCancelled(b)) return false
        const s = String(b.status || '').toLowerCase().replace(/\s+/g, '')
        return s !== 'completed' && s !== 'visitonly'
      }).length,
    [bookings],
  )

  const pendingRefundBookings = useMemo(
    () =>
      bookings.filter((b) => {
        if (!isBookingCancelled(b)) return false
        const rStatus = String(b.refundStatus || '').toUpperCase()
        const payObj = b.payment && typeof b.payment === 'object' ? b.payment : {}
        const hasRzp = Boolean(String(payObj.razorpayPaymentId || b.razorpayPaymentId || '').trim())
        const paise = Math.round(
          Number(b.refundableAmountPaise || Number(b.cancellation?.refundAmount || 0) * 100),
        )
        return rStatus === 'PENDING' && hasRzp && paise > 0
      }),
    [bookings],
  )

  const pendingRefundTotalRupees = useMemo(
    () =>
      Math.round(
        pendingRefundBookings.reduce((sum, b) => {
          const paise = Math.round(
            Number(b.refundableAmountPaise || Number(b.cancellation?.refundAmount || 0) * 100),
          )
          return sum + paise
        }, 0),
      ) / 100,
    [pendingRefundBookings],
  )

  const sortedBookings = useMemo(
    () =>
      bookings
        .filter((booking) => {
          if (statusFilter !== 'all') {
            const st = String(booking.status || '')
            if (statusFilter === 'InProgress') {
              if (!['InProgress', 'Started', 'Paused'].includes(st)) return false
            } else if (statusFilter === 'Cancelled') {
              if (!isBookingCancelled(booking)) return false
            } else if (statusFilter === 'Overdue') {
              if (getOverdueHoldHours(booking) <= 0) return false
            } else if (statusFilter === 'PendingRefunds') {
              const rStatus = String(booking.refundStatus || '').toUpperCase()
              if (!isBookingCancelled(booking) || !['PENDING', 'FAILED'].includes(rStatus)) {
                return false
              }
            } else if (st !== statusFilter) {
              return false
            }
          }
          const cust = customerMap[booking.customerId]
          const cancelMeta = getCancellationMeta(booking)
          const addOnNames = Array.isArray(booking.addOnServices)
            ? booking.addOnServices
                .map((a) => (a && typeof a === 'object' ? a.serviceName ?? a.name : ''))
                .join(' ')
            : ''
          return [
            booking.id,
            booking.bookingCode,
            booking.serviceName,
            booking.serviceVariationTitle,
            booking.customerId,
            cust?.name,
            cust?.phone,
            cust?.email,
            booking.status,
            cancelMeta.reason,
            cancelMeta.initiator,
            bookingAddressSearchText(booking.address),
            addOnNames,
          ]
            .join(' ')
            .toLowerCase()
            .includes(search.toLowerCase())
        })
        .sort((a, b) => {
          const pa = statusPriority[a.status] ?? 99
          const pb = statusPriority[b.status] ?? 99
          return pa - pb
        }),
    [bookings, search, statusFilter, customerMap],
  )

  const resetCreate = () => {
    setCreateForm({
      customerId: '',
      serviceId: '',
      scheduledAt: '',
      address: '',
      latitude: '',
      longitude: '',
      notes: '',
      technicianId: '',
      amount: '',
      variationId: '',
    })
    setCreateOpen(false)
    setCreateAvailability({ loading: false, busyTechIds: new Set(), error: '' })
  }

  const parseDateTimeLocal = (value) => {
    if (!value) return null
    const dt = new Date(value)
    return Number.isNaN(dt.getTime()) ? null : dt
  }

  useEffect(() => {
    const run = async () => {
      if (!createOpen) {
        setCreateAvailability({ loading: false, busyTechIds: new Set(), error: '' })
        return
      }
      const start = parseDateTimeLocal(createForm.scheduledAt)
      const service = serviceMap[createForm.serviceId]
      const durationMinutes = Number(service?.duration || 60)
      if (!start || !service) {
        setCreateAvailability({ loading: false, busyTechIds: new Set(), error: '' })
        return
      }

      const win = getIndiaBookingTimeWindow(start, durationMinutes)
      const workStartMin = schedulingSettings.workingHours.startHour * 60
      const workEndMin = schedulingSettings.workingHours.endHour * 60
      if (
        !win.descriptors.length ||
        win.startMin < workStartMin ||
        win.endMin > workEndMin
      ) {
        setCreateAvailability({
          loading: false,
          busyTechIds: new Set(assignableRoster.map((t) => t.id)),
          error: `Selected time is outside working hours (${schedulingSettings.workingHours.startHour}:00–${schedulingSettings.workingHours.endHour}:00 IST).`,
        })
        return
      }

      setCreateAvailability({ loading: true, busyTechIds: new Set(), error: '' })
      try {
        const addrLine = createForm.address.trim()
        const normalizedAddr = normalizeBookingAddressForStorage(addrLine)
        const addrForGeo = formatBookingAddressForDisplay(normalizedAddr)
        let lat = parseCoord(createForm.latitude)
        let lng = parseCoordLng(createForm.longitude)
        if ((lat == null || lng == null) && addrForGeo !== '—') {
          try {
            const geo = await geocodeAddressString(addrForGeo)
            lat = geo.lat
            lng = geo.lng
          } catch {
            /* optional geocode */
          }
        }
        const busy = new Set()
        const candidates = assignableRoster.filter((t) => {
          if (!service?.categoryId) return true
          return String(t.categoryId || '').trim() === service.categoryId
        })
        const windowOpts = {
          startMin: win.startMin,
          endMin: win.endMin,
          travelBufferMinutes: schedulingSettings.travelBufferMinutes,
        }
        for (const t of candidates) {
          const v = await verifyBusySlotsFree(t.id, win.descriptors, null, windowOpts)
          if (!v.ok) busy.add(t.id)
        }
        setCreateAvailability({ loading: false, busyTechIds: busy, error: '' })
      } catch {
        setCreateAvailability({
          loading: false,
          busyTechIds: new Set(),
          error: 'Could not verify technician slots. Check your connection and Firestore rules.',
        })
      }
    }
    run()
  }, [
    createOpen,
    createForm.scheduledAt,
    createForm.serviceId,
    createForm.address,
    createForm.latitude,
    createForm.longitude,
    serviceMap,
    assignableRoster,
    schedulingSettings.travelBufferMinutes,
    schedulingSettings.workingHours.startHour,
    schedulingSettings.workingHours.endHour,
  ])

  const baseCreateTechnicians = useMemo(
    () => assignableRoster.filter((t) => !createAvailability.busyTechIds.has(t.id)),
    [assignableRoster, createAvailability.busyTechIds],
  )

  const createAvailableTechnicians = useMemo(() => {
    const svc = selectedCreateService
    return baseCreateTechnicians.filter((t) => {
      if (!svc?.categoryId) return true
      return String(t.categoryId || '').trim() === svc.categoryId
    })
  }, [baseCreateTechnicians, selectedCreateService])

  const selectedCreateServiceVariations = useMemo(() => {
    if (!selectedCreateService) return []
    const fromCol = (variations || []).filter(
      (v) => String(v.serviceId || '').trim() === String(selectedCreateService.id || '').trim(),
    )
    return mergeVariationsList(selectedCreateService.variations, fromCol)
  }, [selectedCreateService, variations])

  useEffect(() => {
    const s = selectedCreateService
    const hasVars = Boolean(s?.hasVariations) || selectedCreateServiceVariations.length > 0
    if (!hasVars || !createForm.variationId) return
    const v = selectedCreateServiceVariations.find((x) => String(x.id) === String(createForm.variationId))
    if (v == null) return
    const nextAmount = String(v.price ?? '')
    setCreateForm((c) => (c.amount === nextAmount ? c : { ...c, amount: nextAmount }))
  }, [selectedCreateService, selectedCreateServiceVariations, createForm.variationId])

  useEffect(() => {
    const loadAvailability = async () => {
      if (modalState.mode !== 'assign' || !modalState.booking) {
        setAvailability({ loading: false, busyTechIds: new Set(), error: '' })
        return
      }
      const booking = modalState.booking
      const bookingStart = booking.scheduledAt?.toDate?.()
        ? booking.scheduledAt.toDate()
        : booking.dateTime
          ? new Date(booking.dateTime)
          : null

      if (!bookingStart || Number.isNaN(bookingStart.getTime())) {
        setAvailability({ loading: false, busyTechIds: new Set(), error: '' })
        return
      }

      const service = serviceMap[booking.serviceId]
      const durationMinutes = Number(booking.durationMinutes || 60)
      const win = getIndiaBookingTimeWindow(bookingStart, durationMinutes)
      const workStartMin = schedulingSettings.workingHours.startHour * 60
      const workEndMin = schedulingSettings.workingHours.endHour * 60
      if (
        !win.descriptors.length ||
        win.startMin < workStartMin ||
        win.endMin > workEndMin
      ) {
        setAvailability({
          loading: false,
          busyTechIds: new Set(assignableRoster.map((t) => t.id)),
          error: `Booking time is outside working hours (${schedulingSettings.workingHours.startHour}:00–${schedulingSettings.workingHours.endHour}:00 IST).`,
        })
        return
      }

      setAvailability({ loading: true, busyTechIds: new Set(), error: '' })
      try {
        const busy = new Set()
        const bookingId = booking.id
        const candidates = assignableRoster.filter((t) => {
          if (service?.categoryId && String(t.categoryId || '').trim() !== service.categoryId) return false
          return true
        })
        const windowOpts = {
          startMin: win.startMin,
          endMin: win.endMin,
          travelBufferMinutes: schedulingSettings.travelBufferMinutes,
        }
        for (const t of candidates) {
          const v = await verifyBusySlotsFree(t.id, win.descriptors, bookingId, windowOpts)
          if (!v.ok) busy.add(t.id)
        }
        setAvailability({ loading: false, busyTechIds: busy, error: '' })
      } catch {
        setAvailability({
          loading: false,
          busyTechIds: new Set(),
          error: 'Could not verify technician slots. Check your connection and Firestore rules.',
        })
      }
    }

    loadAvailability()
  }, [
    modalState.mode,
    modalState.booking,
    assignableRoster,
    serviceMap,
    schedulingSettings.travelBufferMinutes,
    schedulingSettings.workingHours.startHour,
    schedulingSettings.workingHours.endHour,
  ])

  useEffect(() => {
    if (!createForm.technicianId) return
    const stillOk = createAvailableTechnicians.some((t) => t.id === createForm.technicianId)
    if (!stillOk) setCreateForm((c) => ({ ...c, technicianId: '' }))
  }, [createForm.technicianId, createAvailableTechnicians])

  const baseAssignTechnicians = useMemo(
    () => assignableRoster.filter((technician) => !availability.busyTechIds.has(technician.id)),
    [assignableRoster, availability.busyTechIds],
  )

  const assignBookingService = modalState.booking?.serviceId
    ? serviceMap[modalState.booking.serviceId]
    : null

  const availableTechnicians = useMemo(() => {
    const svc = assignBookingService
    const filtered = baseAssignTechnicians.filter((t) => {
      if (!svc?.categoryId) return true
      return String(t.categoryId || '').trim() === svc.categoryId
    })
    const bookingLatLng = modalState.booking ? getBookingLatLng(modalState.booking) : { lat: null, lng: null }
    const hasRanking =
      Boolean(rankingSettings?.peakWindows?.length) ||
      filtered.some((t) => getTechnicianRankingScore(t) > 0)
    if (!hasRanking) return filtered
    return [...filtered].sort((a, b) => {
      const scoreDiff = getTechnicianRankingScore(b) - getTechnicianRankingScore(a)
      if (scoreDiff !== 0) return scoreDiff
      const da = technicianDistanceKm(a, bookingLatLng)
      const db = technicianDistanceKm(b, bookingLatLng)
      if (da == null && db == null) return String(a.name || '').localeCompare(String(b.name || ''))
      if (da == null) return 1
      if (db == null) return -1
      return da - db
    })
  }, [baseAssignTechnicians, assignBookingService, modalState.booking, rankingSettings])

  useEffect(() => {
    if (!modalState.booking?.id) return
    const live = bookings.find((b) => b.id === modalState.booking.id)
    if (live && live !== modalState.booking) {
      setModalState((cur) => (cur.booking ? { ...cur, booking: live } : cur))
    }
  }, [bookings, modalState.booking])

  return (
    <div className="space-y-4">
      <PageHeader
        title="Booking Management"
        description="Prioritize new work, assign staff quickly, and keep scheduling clear."
        actions={
          <>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search code, customer, service..."
            />
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-w-[140px]"
            >
              <option value="all">All statuses</option>
              <option value="New">New</option>
              <option value="Assigned">Assigned</option>
              <option value="InProgress">In progress</option>
              <option value="Paused">Paused</option>
              <option value="Overdue">Overdue (48h+)</option>
              <option value="PendingRefunds">Pending Refunds ({pendingRefundBookings.length})</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
            <Button onClick={() => setCreateOpen(true)}>Add Booking</Button>
            <Button
              variant="ghost"
              onClick={() =>
                exportRows(
                  'bookings.csv',
                  sortedBookings.map((booking) => ({
                    ...booking,
                    customerName: customerMap[booking.customerId]?.name || booking.customerId,
                    address: formatBookingAddressForDisplay(booking.address),
                  })),
                )
              }
            >
              Export CSV
            </Button>
            {session?.role === ROLES.SUPER_ADMIN || session?.role === ROLES.BOOKING_MANAGER ? (
              <Button
                variant="ghost"
                disabled={Boolean(mutating.bookingGeocodeBackfill)}
                onClick={async () => {
                  try {
                    await backfillMissingBookingCoordinates()
                  } catch (e) {
                    toast.error(e.message)
                  }
                }}
              >
                {mutating.bookingGeocodeBackfill ? 'Geocoding…' : 'Fill missing coordinates'}
              </Button>
            ) : null}
          </>
        }
      />

      {pendingRefundBookings.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 dark:border-red-500/40 dark:bg-red-950/35">
          <div>
            <p className="text-sm font-bold text-red-800 dark:text-red-200">
              URGENT: {pendingRefundBookings.length} Pending Refund
              {pendingRefundBookings.length > 1 ? 's' : ''} (₹
              {pendingRefundTotalRupees.toLocaleString('en-IN')})
            </p>
            <p className="text-xs text-red-700/90 dark:text-red-300">
              Paid bookings cancelled by customers are waiting for Razorpay refund confirmation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className="border border-red-300 bg-white text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-500/40 dark:bg-slate-900 dark:text-red-300"
              onClick={() => setStatusFilter('PendingRefunds')}
            >
              View Pending
            </Button>
            <Button
              type="button"
              variant="danger"
              className="text-xs font-bold"
              disabled={bulkRefundBusy}
              onClick={() => {
                setBulkRefundTargetIds(null)
                setBulkRefundSummary(null)
                setBulkRefundReason('Admin bulk cancellation refund')
                setBulkRefundModalOpen(true)
              }}
            >
              Refund All Pending ({pendingRefundBookings.length} · ₹
              {pendingRefundTotalRupees.toLocaleString('en-IN')})
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: `All (${bookings.length})` },
          { key: 'New', label: 'New' },
          { key: 'Assigned', label: 'Assigned' },
          { key: 'InProgress', label: 'In Progress' },
          { key: 'Paused', label: 'Paused' },
          { key: 'Overdue', label: `Overdue 48h+ (${overdueCount})` },
          {
            key: 'PendingRefunds',
            label:
              pendingRefundBookings.length > 0
                ? `Pending Refunds (${pendingRefundBookings.length} · ₹${pendingRefundTotalRupees.toLocaleString('en-IN')})`
                : 'Pending Refunds (0)',
          },
          { key: 'Completed', label: 'Completed' },
          { key: 'Cancelled', label: `Cancelled (${cancelledCount})` },
        ].map((pill) => {
          const active = statusFilter === pill.key
          const isAlert =
            (pill.key === 'Overdue' && overdueCount > 0) ||
            (pill.key === 'PendingRefunds' && pendingRefundBookings.length > 0)
          return (
            <button
              key={pill.key}
              type="button"
              onClick={() => setStatusFilter(pill.key)}
              className={[
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition border',
                active
                  ? 'border-primary-600 bg-primary-600 text-white shadow-xs'
                  : isAlert
                    ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
              ].join(' ')}
            >
              {pill.label}
            </button>
          )
        })}
        <span className="ml-auto text-xs font-medium text-slate-500 dark:text-slate-400">
          Active bookings: <strong className="text-slate-900 dark:text-white">{activeCount}</strong>
        </span>
      </div>

      <div className="grid gap-4">
        {loading.bookings ? (
          <Card>
            <p className="text-sm text-slate-500 dark:text-slate-400">Loading bookings...</p>
          </Card>
        ) : null}
        {!loading.bookings && sortedBookings.length === 0 ? (
          <Card>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">No bookings found</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Try another search or status filter, or create a booking.
            </p>
          </Card>
        ) : null}
        {sortedBookings.map((booking) => (
          <Card key={booking.id} className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid gap-1">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {bookingListTitle(booking)}
                </h3>
                <Badge tone={bookingStatusTone(booking.status)}>
                  {booking.status || 'Unknown'}
                </Badge>
                {booking.isRevisit === true ? <Badge tone="info">Revisit</Badge> : null}
                {String(booking.extrasApprovalRequest?.status || '').toLowerCase() === 'pending' ? (
                  <Badge tone="warning">
                    {booking.extrasApprovalRequest?.isEdit ? 'New Quote Pending' : 'Extras Pending'}
                  </Badge>
                ) : null}
                {String(booking.extrasApprovalRequest?.status || '').toLowerCase() === 'rejected' ? (
                  <Badge tone="danger">Quote Rejected</Badge>
                ) : null}
                {String(booking.lifecycleStatus || '').toUpperCase() === 'VISIT_ONLY' ||
                String(booking.status || '').toLowerCase() === 'visit only' ? (
                  <Badge tone="info">
                    Visit Only · ₹{booking.visitOnlyClosure?.visitCharge ?? booking.finalAmount ?? 99} (₹0 comm)
                  </Badge>
                ) : null}
                {getOverdueHoldHours(booking) > 0 ? (
                  <Badge tone="danger">
                    Overdue Hold · {getOverdueHoldHours(booking)}h
                  </Badge>
                ) : null}
                {!isBookingCancelled(booking) && getCancellationMeta(booking).hasPartnerCancel ? (
                  <Badge tone="warning">
                    Partner Cancelled (Reassigned Flow)
                  </Badge>
                ) : null}
              </div>
              {(() => {
                const cMeta = getCancellationMeta(booking)
                if (!isBookingCancelled(booking) && !cMeta.hasPartnerCancel) return null
                return (
                  <div className="mt-1 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-950/25 dark:text-red-200">
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <span><strong>Initiated by:</strong> {cMeta.initiator || 'Unknown'}</span>
                      <span><strong>Reason:</strong> {cMeta.reason || 'Not provided'}</span>
                      {cMeta.ts ? (
                        <span><strong>At:</strong> {formatDateTime(cMeta.ts)}</span>
                      ) : null}
                    </div>
                  </div>
                )
              })()}
              <p className="text-sm text-slate-800 dark:text-slate-200">
                <span className="font-semibold text-slate-900 dark:text-white">Service: </span>
                {booking.serviceName}
              </p>
              {booking.serviceVariationTitle ? (
                <p className="text-sm text-slate-800 dark:text-slate-200">
                  <span className="font-semibold text-slate-900 dark:text-white">Variation: </span>
                  {booking.serviceVariationTitle}
                </p>
              ) : null}
              <p className="truncate text-sm text-slate-800 dark:text-slate-200" title={formatBookingAddressForDisplay(booking.address)}>
                <span className="font-semibold text-slate-900 dark:text-white">Address: </span>
                {formatBookingAddressShort(booking.address)}
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                <span className="font-semibold text-slate-900 dark:text-white">Customer: </span>
                {customerMap[booking.customerId]?.name || booking.customerId}
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                <span className="font-semibold text-slate-900 dark:text-white">Date & time: </span>
                {formatDateTime(
                  booking.scheduledAt?.toDate?.() || booking.dateTime || booking.scheduledAt,
                )}
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-200">
                <span className="font-semibold text-slate-900 dark:text-white">Status: </span>
                {booking.status || 'Unknown'}
              </p>
              {booking.paymentStatus ? (
                <p className="text-sm text-slate-800 dark:text-slate-200">
                  <span className="font-semibold text-slate-900 dark:text-white">Payment: </span>
                  {booking.paymentStatus}
                </p>
              ) : null}
              <BookingPricingSection
                booking={booking}
                compact
                onResolveApprovalRequest={async ({ requestId, approve }) => {
                  try {
                    await resolveAddOnApprovalRequest({ bookingId: booking.id, requestId, approve })
                  } catch (e) {
                    toast.error(e.message)
                  }
                }}
                onResolveExtrasApproval={async ({ approve }) => {
                  try {
                    await resolveExtrasApprovalRequest({ bookingId: booking.id, approve })
                  } catch (e) {
                    toast.error(e.message)
                  }
                }}
                mutatingApprovalRequest={Boolean(mutating.bookingApprovalRequest)}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => setModalState({ mode: 'details', booking })}>
                View Details
              </Button>
              <Button
                onClick={() => {
                  setModalState({ mode: 'assign', booking })
                  setSelectedTechnician('')
                }}
                disabled={booking.status === 'Completed'}
              >
                Assign Technician
              </Button>
              {booking.technicianId && canUnassignStatus(booking.status) ? (
                <Button
                  variant="ghost"
                  disabled={Boolean(mutating.bookingUnassign)}
                  onClick={async () => {
                    if (!window.confirm('Unassign technician and set status back to New?')) return
                    try {
                      await unassignTechnician({ bookingId: booking.id })
                    } catch (e) {
                      toast.error(e.message)
                    }
                  }}
                >
                  Unassign
                </Button>
              ) : null}
              {isCancellableStatus(booking.status) ? (
                <Button
                  variant="danger"
                  disabled={Boolean(mutating.bookingStatus)}
                  onClick={async () => {
                    const reason = window.prompt(
                      'Cancel reason (shown for support / customer context):',
                      'Cancelled by admin',
                    )
                    if (reason == null) return
                    if (!window.confirm('Cancel this booking? Customer will be notified.')) return
                    try {
                      await updateBookingStatus({
                        bookingId: booking.id,
                        status: 'Cancelled',
                        cancelReason: reason,
                        cancelledBy: session?.email || session?.id || 'admin',
                      })
                    } catch (e) {
                      toast.error(e.message)
                    }
                  }}
                >
                  Cancel
                </Button>
              ) : null}
              {booking.status === 'Assigned' ? (
                <Button
                  variant="secondary"
                  disabled={Boolean(mutating.bookingStatus)}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        'Mark this booking InProgress? Prefer technician OTP flow when possible.',
                      )
                    ) {
                      return
                    }
                    try {
                      await updateBookingStatus({
                        bookingId: booking.id,
                        status: 'InProgress',
                      })
                    } catch (e) {
                      toast.error(e.message)
                    }
                  }}
                >
                  Mark started
                </Button>
              ) : null}
              {booking.status !== 'Completed' &&
              booking.status !== 'New' &&
              booking.status !== 'Cancelled' &&
              booking.status !== 'Canceled' ? (
                <Button
                  variant="ghost"
                  disabled={Boolean(mutating.bookingStatus)}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        'Mark this booking Completed? This may affect technician earnings.',
                      )
                    ) {
                      return
                    }
                    try {
                      await updateBookingStatus({ bookingId: booking.id, status: 'Completed' })
                    } catch (e) {
                      toast.error(e.message)
                    }
                  }}
                >
                  Mark completed
                </Button>
              ) : null}
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={Boolean(modalState.booking)}
        title={modalState.mode === 'details' ? 'Booking details' : 'Assign Technician'}
        onClose={() => {
          setModalState({ mode: null, booking: null })
          setRescheduleAt('')
        }}
        className={modalState.mode === 'details' ? 'max-w-4xl' : undefined}
      >
        {modalState.booking ? (
          modalState.mode === 'details' ? (
            <div className="space-y-6 text-sm">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-700 dark:bg-slate-900/60">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    Customer
                  </h4>
                  <p className="text-slate-900 dark:text-white font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Name: </span>
                    {customerMap[modalState.booking.customerId]?.name || '—'}
                  </p>
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Phone: </span>
                    {customerMap[modalState.booking.customerId]?.phone || '—'}
                  </p>
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Email: </span>
                    {customerMap[modalState.booking.customerId]?.email || '—'}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                    <span className="block font-semibold text-slate-800 dark:text-slate-200">Full address</span>
                    {formatBookingAddressForDisplay(customerMap[modalState.booking.customerId]?.address)}
                  </p>
                </div>
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-700 dark:bg-slate-900/60">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                    Booking
                  </h4>
                  <p className="text-slate-900 dark:text-white font-semibold">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Booking code: </span>
                    {modalState.booking.bookingCode ||
                      (modalState.booking.id ? `BK-${String(modalState.booking.id).slice(-6).toUpperCase()}` : '—')}
                  </p>
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Service: </span>
                    {modalState.booking.serviceName || '—'}
                  </p>
                  {modalState.booking.serviceVariationTitle ? (
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Variation: </span>
                      {modalState.booking.serviceVariationTitle}
                    </p>
                  ) : null}
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Date & time: </span>
                    {formatDateTime(
                      modalState.booking.scheduledAt?.toDate?.() ||
                        modalState.booking.dateTime ||
                        modalState.booking.scheduledAt,
                    )}
                  </p>
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Status: </span>
                    {modalState.booking.status || 'Unknown'}
                  </p>
                  {modalState.booking.lifecycleStatus ? (
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Lifecycle: </span>
                      {modalState.booking.lifecycleStatus}
                    </p>
                  ) : null}
                  {modalState.booking.assignmentStatus ? (
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Assignment: </span>
                      {modalState.booking.assignmentStatus}
                    </p>
                  ) : null}
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Technician: </span>
                    {modalState.booking.technicianId
                      ? technicians.find((t) => t.id === modalState.booking.technicianId)?.name ||
                        modalState.booking.technicianId
                      : '—'}
                  </p>
                  {Array.isArray(modalState.booking.partnerAssignments) &&
                  modalState.booking.partnerAssignments.length ? (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        Partner assignments
                      </p>
                      {modalState.booking.partnerAssignments.map((row, idx) => {
                        const partnerId = String(row?.partnerId || '').trim()
                        const partnerName =
                          technicians.find((t) => t.id === partnerId)?.name || partnerId || '—'
                        const categoryLabel =
                          modalState.booking.bookingItems?.find(
                            (it) => String(it?.categoryId || '') === String(row?.categoryId || ''),
                          )?.categoryName ||
                          row?.categoryId ||
                          'Category'
                        const itemIds = Array.isArray(row?.serviceItems) ? row.serviceItems : []
                        const itemTitles = itemIds.map((id) => {
                          const hit = (modalState.booking.bookingItems || []).find(
                            (it) => String(it?.itemId || it?.serviceId || '') === String(id),
                          )
                          return hit?.title || hit?.serviceName || id
                        })
                        return (
                          <div key={`${partnerId}-${idx}`} className="text-slate-800 dark:text-slate-200">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {categoryLabel}: {partnerName}
                              {row?.status ? (
                                <span className="ml-2 text-xs font-normal text-slate-600 dark:text-slate-400">
                                  ({row.status})
                                </span>
                              ) : null}
                            </p>
                            {itemTitles.length ? (
                              <ul className="mt-1 list-inside list-disc text-xs text-slate-700 dark:text-slate-300">
                                {itemTitles.map((t) => (
                                  <li key={t}>{t}</li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                  {Array.isArray(modalState.booking.bookingItems) &&
                  modalState.booking.bookingItems.length > 1 ? (
                    <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        Services in booking
                      </p>
                      <ul className="list-inside list-disc text-slate-800 dark:text-slate-200 font-medium">
                        {modalState.booking.bookingItems.map((it) => (
                          <li key={String(it.itemId || it.serviceId)}>
                            {it.title || it.serviceName || it.serviceId || 'Service'}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Payment: </span>
                    {modalState.booking.payment?.status ||
                      modalState.booking.paymentStatus ||
                      '—'}
                  </p>
                  {(() => {
                    const cMeta = getCancellationMeta(modalState.booking)
                    if (!isBookingCancelled(modalState.booking) && !cMeta.hasPartnerCancel) return null
                    return (
                      <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200">
                        <p className="font-bold uppercase tracking-wider">Cancellation Tracking</p>
                        <p><strong>Initiated by:</strong> {cMeta.initiator || 'Unknown'}</p>
                        <p><strong>Reason:</strong> {cMeta.reason || 'Not recorded'}</p>
                        {cMeta.ts ? <p><strong>Timestamp:</strong> {formatDateTime(cMeta.ts)}</p> : null}
                        {cMeta.history.length > 0 ? (
                          <div className="mt-1 space-y-1 border-t border-red-200/80 pt-1.5">
                            <p className="font-semibold">History ({cMeta.history.length}):</p>
                            {cMeta.history.map((h, idx) => (
                              <p key={idx}>
                                · {h.cancelledBy || 'partner'} ({h.partnerName || h.partnerId || '—'}): {h.reasonDisplay || h.reason} {h.cancelledAt ? `· ${formatDateTime(h.cancelledAt)}` : ''}
                              </p>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    )
                  })()}
                  {!['Completed', 'Cancelled', 'Canceled'].includes(String(modalState.booking.status || '')) ? (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        OTP Fallback &amp; Hold Policy
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          className="text-xs"
                          disabled={fallbackCodeState.loading}
                          onClick={async () => {
                            setFallbackCodeState({ bookingId: modalState.booking.id, loading: true, code: '', expiresAt: '' })
                            try {
                              const res = await generateStartFallbackCode(modalState.booking.id)
                              setFallbackCodeState({
                                bookingId: modalState.booking.id,
                                loading: false,
                                code: res.code,
                                expiresAt: res.expiresAt,
                              })
                              toast.success(`Single-use start code generated: ${res.code}`)
                            } catch (e) {
                              setFallbackCodeState({ bookingId: null, loading: false, code: '', expiresAt: '' })
                              toast.error(e.message)
                            }
                          }}
                        >
                          {fallbackCodeState.loading ? 'Generating…' : 'Generate Single-Use Start Code'}
                        </Button>
                        {getOverdueHoldHours(modalState.booking) > 0 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-xs text-amber-700 dark:text-amber-300"
                            disabled={grantingHoldExc}
                            onClick={async () => {
                              setGrantingHoldExc(true)
                              try {
                                await grantHoldPolicyException(modalState.booking.id, 24)
                                toast.success('Granted 24h hold policy exception.')
                              } catch (e) {
                                toast.error(e.message)
                              } finally {
                                setGrantingHoldExc(false)
                              }
                            }}
                          >
                            {grantingHoldExc ? 'Granting…' : 'Grant 24h Hold Exception'}
                          </Button>
                        ) : null}
                      </div>
                      {fallbackCodeState.bookingId === modalState.booking.id && fallbackCodeState.code ? (
                        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                          <p className="font-bold">
                            Single-Use Code: <span className="font-mono text-base tracking-widest">{fallbackCodeState.code}</span>
                          </p>
                          <p className="mt-0.5">
                            Valid once until {formatDateTime(fallbackCodeState.expiresAt)}. Share only after verifying customer/partner.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Payment ops
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {['paid', 'unpaid', 'refunded'].map((status) => (
                        <Button
                          key={status}
                          type="button"
                          variant="ghost"
                          className="text-xs capitalize"
                          disabled={Boolean(mutating.bookingPayment)}
                          onClick={async () => {
                            try {
                              await updateBookingPayment({
                                bookingId: modalState.booking.id,
                                paymentStatus: status,
                              })
                            } catch (e) {
                              toast.error(e.message)
                            }
                          }}
                        >
                          Mark {status}
                        </Button>
                      ))}
                      {modalState.booking.paymentRequest ? (
                        <Button
                          type="button"
                          variant="ghost"
                          className="text-xs text-amber-700 dark:text-amber-300 font-semibold"
                          disabled={Boolean(mutating.bookingPayment)}
                          onClick={async () => {
                            try {
                              await updateBookingPayment({
                                bookingId: modalState.booking.id,
                                clearPaymentRequest: true,
                              })
                            } catch (e) {
                              toast.error(e.message)
                            }
                          }}
                        >
                          Clear payment request
                        </Button>
                      ) : null}
                    </div>
                    {modalState.booking.paymentRequest ? (
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Stuck request:{' '}
                        {typeof modalState.booking.paymentRequest === 'object'
                          ? String(modalState.booking.paymentRequest.status || 'pending')
                          : 'present'}
                      </p>
                    ) : null}
                    {(() => {
                      const bk = modalState.booking
                      const payObj = bk.payment && typeof bk.payment === 'object' ? bk.payment : {}
                      const rzpPaymentId = String(payObj.razorpayPaymentId || bk.razorpayPaymentId || '').trim()
                      if (!rzpPaymentId) return null
                      const refundStatus = String(bk.refundStatus || '').toUpperCase()
                      const paidAmt = Math.round(Number(payObj.amount ?? bk.paidAmount ?? bk.totalAmount ?? 0) * 100) / 100
                      const alreadyRefunded = Math.round(Number(bk.refundedTotalAmount ?? 0) * 100) / 100
                      const maxRefundable = Math.max(0, Math.round((paidAmt - alreadyRefunded) * 100) / 100)
                      const canIssueRefund =
                        maxRefundable > 0 && refundStatus !== 'PROCESSED' && refundStatus !== 'PROCESSING'

                      return (
                        <div className="mt-2 space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              Razorpay: {rzpPaymentId}
                            </span>
                            {refundStatus ? (
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  refundStatus === 'PROCESSED'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                                    : refundStatus === 'PROCESSING'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                                }`}
                              >
                                Refund: {refundStatus}
                                {alreadyRefunded > 0 ? ` (₹${alreadyRefunded})` : ''}
                              </span>
                            ) : null}
                          </div>
                          {canIssueRefund && !refundFormOpen ? (
                            <Button
                              type="button"
                              variant="ghost"
                              className="text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                              onClick={() => {
                                const suggested = Number(bk.cancellation?.refundAmount)
                                const initialAmt =
                                  Number.isFinite(suggested) && suggested > 0 && suggested <= maxRefundable
                                    ? suggested
                                    : maxRefundable
                                setRefundAmount(String(initialAmt))
                                setRefundReason(String(bk.cancellation?.reason || 'Admin cancellation refund'))
                                setRefundFormOpen(true)
                              }}
                            >
                              Issue Razorpay Refund (max ₹{maxRefundable})
                            </Button>
                          ) : null}
                          {canIssueRefund && refundFormOpen ? (
                            <div className="space-y-2 rounded-lg border border-rose-200 bg-rose-50/50 p-2.5 dark:border-rose-900/60 dark:bg-rose-950/20">
                              <div className="grid gap-2 sm:grid-cols-2">
                                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  Refund Amount (₹, max {maxRefundable})
                                  <input
                                    type="number"
                                    min="1"
                                    max={maxRefundable}
                                    step="0.01"
                                    value={refundAmount}
                                    onChange={(e) => setRefundAmount(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                  />
                                </label>
                                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  Reason
                                  <input
                                    type="text"
                                    maxLength={200}
                                    value={refundReason}
                                    onChange={(e) => setRefundReason(e.target.value)}
                                    placeholder="Cancellation / customer refund"
                                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                  />
                                </label>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  variant="danger"
                                  className="text-xs"
                                  disabled={refundBusy}
                                  onClick={async () => {
                                    const parsed = Number(refundAmount)
                                    if (!Number.isFinite(parsed) || parsed <= 0) {
                                      toast.error('Enter a valid positive refund amount.')
                                      return
                                    }
                                    if (parsed > maxRefundable + 0.01) {
                                      toast.error(`Refund amount cannot exceed ₹${maxRefundable}.`)
                                      return
                                    }
                                    setRefundBusy(true)
                                    try {
                                      const res = await processBookingRefund({
                                        bookingId: bk.id,
                                        amount: Math.min(parsed, maxRefundable),
                                        reason: refundReason.trim() || 'Admin cancellation refund',
                                      })
                                      toast.success(
                                        `Razorpay refund ₹${res.amount} processed (${res.refundId || 'done'}).`,
                                      )
                                      setRefundFormOpen(false)
                                    } catch (e) {
                                      toast.error(e.message || 'Refund failed')
                                    } finally {
                                      setRefundBusy(false)
                                    }
                                  }}
                                >
                                  {refundBusy ? 'Processing…' : 'Confirm Refund'}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="text-xs"
                                  disabled={refundBusy}
                                  onClick={() => setRefundFormOpen(false)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      )
                    })()}
                  </div>
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Reschedule
                    </p>
                    <Field label="New date & time">
                      <Input
                        type="datetime-local"
                        value={
                          rescheduleAt ||
                          toDateTimeLocal(
                            modalState.booking.scheduledAt?.toDate?.() ||
                              modalState.booking.dateTime ||
                              modalState.booking.scheduledAt,
                          )
                        }
                        onChange={(e) => setRescheduleAt(e.target.value)}
                      />
                    </Field>
                    <Button
                      type="button"
                      disabled={Boolean(mutating.bookingReschedule)}
                      onClick={async () => {
                        const value =
                          rescheduleAt ||
                          toDateTimeLocal(
                            modalState.booking.scheduledAt?.toDate?.() ||
                              modalState.booking.dateTime ||
                              modalState.booking.scheduledAt,
                          )
                        if (!value) {
                          toast.error('Pick a date and time.')
                          return
                        }
                        try {
                          await rescheduleBooking({
                            bookingId: modalState.booking.id,
                            scheduledAt: value,
                          })
                          setRescheduleAt('')
                        } catch (e) {
                          toast.error(e.message)
                        }
                      }}
                    >
                      {mutating.bookingReschedule ? 'Saving…' : 'Save schedule'}
                    </Button>
                  </div>
                  <div className="mt-3 space-y-2 rounded-xl border border-orange-300 bg-orange-50/70 p-3 dark:border-orange-500/30 dark:bg-orange-950/25">
                    <p className="text-xs font-bold uppercase tracking-wider text-orange-900 dark:text-orange-200">
                      Invoice
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Status: </span>
                      {modalState.booking.invoiceStatus ||
                        (modalState.booking.invoicePdfUrl ? 'issued' : '—')}
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Number: </span>
                      {modalState.booking.invoiceNumber || '—'}
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Date: </span>
                      {formatDateTime(
                        modalState.booking.invoiceCreatedAt?.toDate?.() ||
                          modalState.booking.invoiceCreatedAt,
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        variant="ghost"
                        disabled={!modalState.booking.invoicePdfUrl}
                        onClick={() =>
                          void openBookingInvoicePdf(modalState.booking).catch((e) =>
                            toast.error(e.message || 'Could not open invoice'),
                          )
                        }
                      >
                        View Invoice
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={!modalState.booking.invoicePdfUrl}
                        onClick={() =>
                          void openBookingInvoicePdf(modalState.booking).catch((e) =>
                            toast.error(e.message || 'Could not open invoice'),
                          )
                        }
                      >
                        Download PDF
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={!modalState.booking.invoicePdfUrl}
                        onClick={async () => {
                          try {
                            const stored = String(modalState.booking.invoicePdfUrl || '').trim()
                            if (/res\.cloudinary\.com/i.test(stored)) {
                              await navigator.clipboard.writeText(stored)
                            } else {
                              const result = await regenerateInvoice({
                                bookingId: modalState.booking.id,
                                sendEmail: false,
                              })
                              await navigator.clipboard.writeText(result?.pdfUrl || stored)
                            }
                            toast.success('Invoice URL copied')
                          } catch {
                            toast.error('Could not copy URL')
                          }
                        }}
                      >
                        Copy URL
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={!modalState.booking.invoicePdfUrl && !modalState.booking.invoiceId}
                        onClick={async () => {
                          try {
                            await resendInvoiceEmail({
                              bookingId: modalState.booking.id,
                              invoiceId: modalState.booking.invoiceId,
                            })
                            toast.success('Invoice email resent')
                          } catch (e) {
                            toast.error(e.message || 'Resend failed')
                          }
                        }}
                      >
                        Resend Email
                      </Button>
                      <Button
                        onClick={async () => {
                          try {
                            const result = await regenerateInvoice({
                              bookingId: modalState.booking.id,
                              sendEmail: true,
                            })
                            toast.success(
                              result?.invoiceNumber
                                ? `Invoice ${result.invoiceNumber} ready`
                                : 'Invoice regenerated',
                            )
                          } catch (e) {
                            toast.error(e.message || 'Regenerate failed')
                          }
                        }}
                      >
                        Regenerate Invoice
                      </Button>
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                    <span className="block font-semibold text-slate-800 dark:text-slate-200">Job address</span>
                    {formatBookingAddressForDisplay(modalState.booking.address)}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                    <span className="block font-semibold text-slate-800 dark:text-slate-200">Notes</span>
                    {(() => {
                      const n = modalState.booking.notes
                      if (n == null || n === '') return '—'
                      if (typeof n === 'string') return n.trim() || '—'
                      return String(n)
                    })()}
                  </p>
                </div>
              </div>
              <BookingWorkProofSection booking={modalState.booking} />
              <BookingPricingSection
                booking={modalState.booking}
                showAddOnActions
                mutatingAddOn={Boolean(mutating.bookingAddOn)}
                mutatingApprovalRequest={Boolean(mutating.bookingApprovalRequest)}
                onResolveApprovalRequest={async ({ requestId, approve }) => {
                  try {
                    await resolveAddOnApprovalRequest({
                      bookingId: modalState.booking.id,
                      requestId,
                      approve,
                    })
                  } catch (e) {
                    toast.error(e.message)
                  }
                }}
                onResolveExtrasApproval={async ({ approve }) => {
                  try {
                    await resolveExtrasApprovalRequest({
                      bookingId: modalState.booking.id,
                      approve,
                    })
                  } catch (e) {
                    toast.error(e.message)
                  }
                }}
                onSetAddOnStatus={async (index, status) => {
                  try {
                    await updateBookingAddOnApproval({
                      bookingId: modalState.booking.id,
                      index,
                      approvalStatus: status,
                    })
                  } catch (e) {
                    toast.error(e.message)
                  }
                }}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 text-sm dark:border-slate-700 dark:bg-slate-900/60">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {modalState.booking.serviceName}
                </p>
                <p className="mt-2 text-slate-800 dark:text-slate-200">
                  <span className="font-semibold text-slate-900 dark:text-white">Address: </span>
                  {formatBookingAddressForDisplay(modalState.booking.address)}
                </p>
                <p className="mt-1 text-slate-800 dark:text-slate-200">
                  <span className="font-semibold text-slate-900 dark:text-white">Date & time: </span>
                  {formatDateTime(
                    modalState.booking.scheduledAt?.toDate?.() ||
                      modalState.booking.dateTime ||
                      modalState.booking.scheduledAt,
                  )}
                </p>
                <p className="mt-1 text-slate-800 dark:text-slate-200">
                  <span className="font-semibold text-slate-900 dark:text-white">Status: </span>
                  {modalState.booking.status}
                </p>
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Only technicians whose category matches this booking’s service, are within radius, have all hourly
                slots free for this window (see busySlots in Firestore), and are verified (approved, not suspended) are listed.
              </p>
              {availability.loading ? (
                <div className="text-sm text-slate-500 dark:text-slate-400">Checking availability...</div>
              ) : null}
              {availability.error ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                  {availability.error}
                </div>
              ) : null}
              <Select value={selectedTechnician} onChange={(event) => setSelectedTechnician(event.target.value)}>
                <option value="">Select technician</option>
                {availableTechnicians.map((technician) => {
                  const score = getTechnicianRankingScore(technician)
                  const dist = technicianDistanceKm(technician, getBookingLatLng(modalState.booking))
                  const distLabel = dist == null ? '' : ` • ${dist.toFixed(1)} km`
                  const scoreLabel = score > 0 || rankingSettings?.peakWindows?.length ? ` • score ${score}` : ''
                  return (
                    <option key={technician.id} value={technician.id}>
                      {technician.name} • {categoryMap[technician.categoryId] || '—'}
                      {scoreLabel}
                      {distLabel}
                    </option>
                  )
                })}
              </Select>
              {!availability.loading && !availability.error && availableTechnicians.length === 0 ? (
                <p className="text-sm text-amber-700 dark:text-amber-300">No technician available for this slot.</p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setModalState({ mode: null, booking: null })}>
                  Cancel
                </Button>
                <Button
                  disabled={!selectedTechnician || availability.loading || Boolean(mutating.bookingAssign)}
                  onClick={async () => {
                    try {
                      await assignTechnician({
                        bookingId: modalState.booking.id,
                        technicianId: selectedTechnician,
                      })
                      setModalState({ mode: null, booking: null })
                    } catch (e) {
                      toast.error(e.message)
                    }
                  }}
                >
                  {mutating.bookingAssign ? 'Assigning...' : 'Confirm Assignment'}
                </Button>
              </div>
            </div>
          )
        ) : null}
      </Modal>

      <Modal
        open={createOpen}
        title="Add Booking"
        onClose={resetCreate}
        className="max-h-[80vh] max-w-4xl overflow-hidden"
        bodyClassName="overflow-y-auto pr-1"
      >
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault()
            try {
              const customer = customerMap[createForm.customerId]
              const service = serviceMap[createForm.serviceId]
              const scheduledAt = parseDateTimeLocal(createForm.scheduledAt)

              if (!customer || !service || !scheduledAt) {
                toast.error('Please select customer, service, and booking date/time.')
                return
              }

              const addressRaw =
                createForm.address.trim() ||
                addressToFormString(customer.address) ||
                ''
              const address = normalizeBookingAddressForStorage(addressRaw)
              if (formatBookingAddressForDisplay(address) === '—') {
                toast.error('Address is required.')
                return
              }

              const technicianId = createForm.technicianId || ''
              if (technicianId && createAvailability.busyTechIds.has(technicianId)) {
                toast.error('Selected technician is already booked at this time.')
                return
              }

              if (service.hasVariations) {
                if (!String(createForm.variationId || '').trim()) {
                  toast.error('Select a service variation.')
                  return
                }
              } else if (!Number.isFinite(Number(createForm.amount)) || Number(createForm.amount) < 0) {
                toast.error('Enter a valid service price.')
                return
              }

              await createBooking({
                customerId: customer.id,
                serviceId: service.id,
                serviceName: service.name,
                scheduledAt,
                address,
                latitude: createForm.latitude,
                longitude: createForm.longitude,
                notes: createForm.notes,
                durationMinutes: Number(service.duration || 60),
                amount: Number(createForm.amount || 0),
                visitingCharge: Number(service.visitingCharge || 0),
                technicianId: technicianId || null,
                variationId: createForm.variationId || '',
              })

              resetCreate()
            } catch (error) {
              toast.error(error.message)
            }
          }}
        >
          <Field label="Customer">
            <Select
              value={createForm.customerId}
              onChange={(e) => {
                const customerId = e.target.value
                const customer = customerMap[customerId]
                setCreateForm((c) => ({
                  ...c,
                  customerId,
                  address:
                    customer != null
                      ? addressToFormString(customer.address) || c.address
                      : c.address,
                }))
              }}
              required
            >
              <option value="">Select customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} • {c.phone}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Service">
            <Select
              value={createForm.serviceId}
              onChange={(e) => {
                const serviceId = e.target.value
                const svc = serviceMap[serviceId]
                setCreateForm((c) => ({
                  ...c,
                  serviceId,
                  variationId: '',
                  amount: svc?.hasVariations ? '' : svc ? String(svc.price || 0) : c.amount,
                }))
              }}
              required
            >
              <option value="">Select service</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>

          {selectedCreateService?.hasVariations || selectedCreateServiceVariations.length > 0 ? (
            <Field label="Variation">
              <Select
                value={createForm.variationId}
                onChange={(e) => setCreateForm((c) => ({ ...c, variationId: e.target.value }))}
                required
              >
                <option value="">Select variation</option>
                {selectedCreateServiceVariations.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} — {currency(Number(v.price))}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          <Field label="Booking Date & Time">
            <Input
              type="datetime-local"
              value={createForm.scheduledAt}
              onChange={(e) => setCreateForm((c) => ({ ...c, scheduledAt: e.target.value }))}
              required
            />
          </Field>

          <Field label="Technician (optional)">
            <Select
              value={createForm.technicianId}
              onChange={(e) => setCreateForm((c) => ({ ...c, technicianId: e.target.value }))}
              disabled={!createForm.scheduledAt || createAvailability.loading}
            >
              <option value="">Not assigned</option>
              {createAvailableTechnicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} • {categoryMap[t.categoryId] || '—'} • {formatSkillsDisplay(t.skills) || '—'}
                </option>
              ))}
            </Select>
            {!createAvailability.loading &&
            !createAvailability.error &&
            createForm.scheduledAt &&
            createForm.serviceId &&
            createAvailableTechnicians.length === 0 ? (
              <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                No technician available for this slot.
              </p>
            ) : null}
          </Field>

          <Field
            label={selectedCreateService?.hasVariations ? 'Service price (from variation)' : 'Service price'}
          >
            <Input
              type="number"
              min="0"
              value={createForm.amount}
              onChange={(e) => setCreateForm((c) => ({ ...c, amount: e.target.value }))}
              placeholder={selectedCreateService?.hasVariations ? 'Pulled from selected variation' : 'Enter booking price'}
              disabled={Boolean(selectedCreateService?.hasVariations)}
              required
            />
          </Field>

          <div className="md:col-span-2">
            <Field label="Address">
              <Input
                value={createForm.address}
                onChange={(e) => setCreateForm((c) => ({ ...c, address: e.target.value }))}
                required
              />
            </Field>
          </div>

          <Field label="Latitude (optional override)">
            <Input
              type="number"
              step="any"
              value={createForm.latitude}
              onChange={(e) => setCreateForm((c) => ({ ...c, latitude: e.target.value }))}
              placeholder="Leave blank to geocode from address"
            />
          </Field>
          <Field label="Longitude (optional override)">
            <Input
              type="number"
              step="any"
              value={createForm.longitude}
              onChange={(e) => setCreateForm((c) => ({ ...c, longitude: e.target.value }))}
              placeholder="Leave blank to geocode from address"
            />
          </Field>

          <div className="md:col-span-2 rounded-2xl border border-[var(--outline-variant)]/60 bg-[var(--surface-low)]/50 px-4 py-3 text-sm text-[var(--on-surface-variant)]">
            <p>
              Optional <code className="rounded bg-[var(--surface-high)] px-1">latitude</code> /{' '}
              <code className="rounded bg-[var(--surface-high)] px-1">longitude</code> override the map pin. If left
              blank, coordinates are filled when geocoding succeeds (same as <strong>Fill missing coordinates</strong>).
            </p>
            <p className="mt-2">
              Coordinates use Google Maps Geocoding via{' '}
              <code className="rounded bg-[var(--surface-high)] px-1">VITE_GOOGLE_GEOCODING_API_KEY</code> or the
              backend Google Maps proxy (<code className="rounded bg-[var(--surface-high)] px-1">/api/maps/geocode</code>).
            </p>
          </div>

          <div className="md:col-span-2">
            <Field label="Notes (optional)">
              <Textarea
                value={createForm.notes}
                onChange={(e) => setCreateForm((c) => ({ ...c, notes: e.target.value }))}
                className="min-h-24"
              />
            </Field>
          </div>

          {createAvailability.loading ? (
            <div className="md:col-span-2 text-sm text-slate-500 dark:text-slate-400">
              Checking technician availability...
            </div>
          ) : null}
          {createAvailability.error ? (
            <div className="md:col-span-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
              {createAvailability.error}
            </div>
          ) : null}

          <div className="md:col-span-2 flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={resetCreate} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={Boolean(mutating.bookingCreate)}
            >
              {mutating.bookingCreate ? 'Saving…' : 'Create Booking'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={bulkRefundModalOpen}
        title={bulkRefundSummary ? 'Bulk Refund Summary' : 'Confirm Refund All Pending'}
        onClose={() => {
          if (bulkRefundBusy) return
          setBulkRefundModalOpen(false)
        }}
      >
        {!bulkRefundSummary ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {bulkRefundTargetIds?.length ? (
                <>
                  Retry Razorpay refunds for{' '}
                  <strong>{bulkRefundTargetIds.length} failed booking(s)</strong>?
                </>
              ) : (
                <>
                  Process Razorpay refunds for all{' '}
                  <strong>{pendingRefundBookings.length} pending cancelled booking(s)</strong>{' '}
                  totaling{' '}
                  <strong>₹{pendingRefundTotalRupees.toLocaleString('en-IN')}</strong>?
                </>
              )}
            </p>
            <Field label="Refund reason">
              <Input
                value={bulkRefundReason}
                maxLength={200}
                onChange={(e) => setBulkRefundReason(e.target.value)}
                disabled={bulkRefundBusy}
              />
            </Field>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Each booking is locked atomically before calling Razorpay to prevent double-refunds.
              One failed booking will not stop the remaining batch.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                disabled={bulkRefundBusy}
                onClick={() => setBulkRefundModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={bulkRefundBusy}
                onClick={async () => {
                  setBulkRefundBusy(true)
                  try {
                    const summary = await processBulkBookingRefund({
                      refundAllPending: !bulkRefundTargetIds?.length,
                      bookingIds: bulkRefundTargetIds?.length ? bulkRefundTargetIds : undefined,
                      reason: bulkRefundReason.trim() || 'Admin bulk cancellation refund',
                    })
                    setBulkRefundSummary(summary)
                    if (summary.succeeded > 0) {
                      toast.success(
                        `${summary.succeeded} refund(s) processed (₹${(
                          (summary.totalRefundedPaise || 0) / 100
                        ).toLocaleString('en-IN')}).`,
                      )
                    }
                    if (summary.failed > 0) {
                      toast.error(`${summary.failed} refund(s) failed. See summary to retry.`)
                    }
                  } catch (err) {
                    toast.error(err.message || 'Bulk refund failed')
                  } finally {
                    setBulkRefundBusy(false)
                  }
                }}
              >
                {bulkRefundBusy
                  ? 'Processing refunds…'
                  : bulkRefundTargetIds?.length
                    ? `Retry ${bulkRefundTargetIds.length} Refund(s)`
                    : `Confirm Refund All (₹${pendingRefundTotalRupees.toLocaleString('en-IN')})`}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800/60">
              <p className="font-bold text-slate-900 dark:text-white">
                {bulkRefundSummary.succeeded} refunded successfully, {bulkRefundSummary.failed} failed
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Total refunded: ₹
                {((bulkRefundSummary.totalRefundedPaise || 0) / 100).toLocaleString('en-IN')} out of{' '}
                {bulkRefundSummary.total} booking(s).
              </p>
            </div>
            {Array.isArray(bulkRefundSummary.results) && bulkRefundSummary.results.length > 0 ? (
              <div className="max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
                {bulkRefundSummary.results.map((item) => (
                  <div
                    key={item.bookingId}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-slate-900 dark:text-white">
                        #{item.bookingCode || item.bookingId.slice(-6)}
                      </p>
                      {item.ok ? (
                        <p className="text-emerald-700 dark:text-emerald-300">
                          ₹{((item.refundedAmountPaise || 0) / 100).toLocaleString('en-IN')} ·{' '}
                          {item.refundId}
                        </p>
                      ) : (
                        <p className="text-rose-700 dark:text-rose-300">{item.error}</p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        item.ok
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                      }`}
                    >
                      {item.ok ? 'Refunded' : 'Failed'}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {bulkRefundSummary.failed > 0 ? (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => {
                    const failedIds = (bulkRefundSummary.results || [])
                      .filter((r) => !r.ok)
                      .map((r) => r.bookingId)
                    setBulkRefundTargetIds(failedIds)
                    setBulkRefundSummary(null)
                  }}
                >
                  Retry Failed ({bulkRefundSummary.failed})
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setBulkRefundModalOpen(false)
                  setBulkRefundSummary(null)
                  setBulkRefundTargetIds(null)
                }}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
