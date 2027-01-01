import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button, Card, Field, Input, PageHeader } from '../components/ui'
import { BrandLogoSettingsCard } from '../components/BrandLogoSettingsCard'
import { LauncherIconsSettingsCard } from '../components/LauncherIconsSettingsCard'
import { PartnerBannersSettingsCard } from '../components/PartnerBannersSettingsCard'
import { PostBookingFeedbackCard } from '../components/PostBookingFeedbackCard'
import { FeatureFlagsCard } from '../components/FeatureFlagsCard'
import { WallPanelComingSoonCard } from '../components/LiveStatusToggle'
import { useApp } from '../context/useApp'
import { DEFAULT_ADDON_FEE_PERCENT } from '../utils/bookingFinance'
import { DEFAULT_PLATFORM_COMMISSION_PERCENT, formatDateTime } from '../utils/helpers'

function formatSettingsTime(updatedAt) {
  if (!updatedAt) return '—'
  try {
    const d = typeof updatedAt.toDate === 'function' ? updatedAt.toDate() : new Date(updatedAt)
    if (Number.isNaN(d.getTime())) return '—'
    return formatDateTime(d)
  } catch {
    return '—'
  }
}

export function PlatformSettingsPage() {
  const { platformSettings, updatePlatformGeneral, loading, mutating } = useApp()
  const [radiusKm, setRadiusKm] = useState('')
  const [commission, setCommission] = useState('')
  const [addonCommission, setAddonCommission] = useState('')
  const [spareCommission, setSpareCommission] = useState('')
  const [customerFeeType, setCustomerFeeType] = useState('fixed')
  const [customerFeeValue, setCustomerFeeValue] = useState('0')
  const [googleReviewInput, setGoogleReviewInput] = useState('')

  useEffect(() => {
    const r = platformSettings?.defaultTechnicianServiceRadiusKm
    const c = platformSettings?.platformCommissionPercent
    const a = platformSettings?.addonFeePercent
    setRadiusKm(r != null && r !== '' ? String(r) : '')
    setCommission(c != null && c !== '' ? String(c) : '')
    setAddonCommission(a != null && a !== '' ? String(a) : '')
    setSpareCommission(
      platformSettings?.sparePartCommissionPercent != null &&
        platformSettings?.sparePartCommissionPercent !== ''
        ? String(platformSettings.sparePartCommissionPercent)
        : a != null && a !== ''
          ? String(a)
          : '',
    )
    setCustomerFeeType(
      String(platformSettings?.customerPlatformFeeType || 'fixed').toLowerCase() === 'percent'
        ? 'percent'
        : 'fixed',
    )
    setCustomerFeeValue(
      platformSettings?.customerPlatformFeeValue != null &&
        platformSettings?.customerPlatformFeeValue !== ''
        ? String(platformSettings.customerPlatformFeeValue)
        : '0',
    )
    setGoogleReviewInput(
      platformSettings?.googleReviewUrl != null && platformSettings?.googleReviewUrl !== ''
        ? String(platformSettings.googleReviewUrl)
        : '',
    )
  }, [
    platformSettings?.updatedAt,
    platformSettings?.defaultTechnicianServiceRadiusKm,
    platformSettings?.platformCommissionPercent,
    platformSettings?.addonFeePercent,
    platformSettings?.sparePartCommissionPercent,
    platformSettings?.customerPlatformFeeType,
    platformSettings?.customerPlatformFeeValue,
    platformSettings?.googleReviewUrl,
  ])

  const onSubmit = async (e) => {
    e.preventDefault()
    const r = Number(radiusKm)
    const c = Number(commission)
    const a = Number(addonCommission)
    const spare = Number(spareCommission)
    const feeVal = Number(customerFeeValue)
    if (!Number.isFinite(r) || r < 0) {
      toast.error('Partner map radius must be 0 or more. It does not limit bookings.')
      return
    }
    if (!Number.isFinite(c) || c < 0 || c > 100) {
      toast.error('Service commission must be between 0 and 100.')
      return
    }
    if (!Number.isFinite(a) || a < 0 || a > 100) {
      toast.error('Additional service commission must be between 0 and 100.')
      return
    }
    if (!Number.isFinite(spare) || spare < 0 || spare > 100) {
      toast.error('Spare part commission must be between 0 and 100.')
      return
    }
    if (!Number.isFinite(feeVal) || feeVal < 0) {
      toast.error('Customer platform fee must be 0 or more.')
      return
    }
    if (customerFeeType === 'percent' && feeVal > 100) {
      toast.error('Customer platform fee percent must be between 0 and 100.')
      return
    }
    try {
      await updatePlatformGeneral({
        defaultTechnicianServiceRadiusKm: r,
        platformCommissionPercent: c,
        addonFeePercent: a,
        sparePartCommissionPercent: spare,
        customerPlatformFeeType: customerFeeType,
        customerPlatformFeeValue: feeVal,
        googleReviewUrl: googleReviewInput,
      })
    } catch (err) {
      toast.error(err?.message || 'Could not save settings.')
    }
  }

  const busy = Boolean(mutating.platformSettings)
  const settingsLoading = loading.platformSettings

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Platform Settings"
        description="Live commission, fee, branding & feature flag settings. All online payments process exclusively via Razorpay."
      />

      <Card className="space-y-5 rounded-xl border border-[#E2E8F0] p-5 dark:border-slate-700 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Last updated:{' '}
            <span className="font-bold text-slate-900 dark:text-white">
              {settingsLoading ? 'Loading…' : formatSettingsTime(platformSettings?.updatedAt)}
            </span>
          </p>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Online Gateway: Razorpay Only
          </span>
        </div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
          Bookings created before fee snapshots use code defaults ({DEFAULT_PLATFORM_COMMISSION_PERCENT}% /{' '}
          {DEFAULT_ADDON_FEE_PERCENT}% ) in the admin UI until you migrate data.
        </p>

        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="Partner map radius (KM, display only)">
            <Input
              type="number"
              min="0"
              step="0.1"
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              placeholder="e.g. 10"
              disabled={busy || settingsLoading}
            />
          </Field>
          <Field label="Company commission on service (%)">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={commission}
              onChange={(e) => setCommission(e.target.value)}
              placeholder="0–100"
              disabled={busy || settingsLoading}
              required
            />
          </Field>
          <Field label="Company commission on additional services (%)">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={addonCommission}
              onChange={(e) => setAddonCommission(e.target.value)}
              placeholder="0–100"
              disabled={busy || settingsLoading}
              required
            />
          </Field>
          <Field label="Company commission on spare parts (%)">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={spareCommission}
              onChange={(e) => setSpareCommission(e.target.value)}
              placeholder="0–100"
              disabled={busy || settingsLoading}
              required
            />
          </Field>
          <Field label="Customer Platform & Convenience Fee type">
            <select
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              value={customerFeeType}
              onChange={(e) => setCustomerFeeType(e.target.value)}
              disabled={busy || settingsLoading}
            >
              <option value="fixed">Fixed amount (₹)</option>
              <option value="percent">Percentage of service value</option>
            </select>
          </Field>
          <Field label={customerFeeType === 'percent' ? 'Customer Platform & Convenience Fee (%)' : 'Customer Platform & Convenience Fee (₹)'}>
            <Input
              type="number"
              min="0"
              max={customerFeeType === 'percent' ? '100' : undefined}
              step="0.01"
              value={customerFeeValue}
              onChange={(e) => setCustomerFeeValue(e.target.value)}
              disabled={busy || settingsLoading}
              required
            />
          </Field>
          <Field label="Google Review URL">
            <Input
              type="url"
              value={googleReviewInput}
              onChange={(e) => setGoogleReviewInput(e.target.value)}
              placeholder="https://g.page/r/.../review"
              disabled={busy || settingsLoading}
            />
          </Field>
          <Button type="submit" disabled={busy || settingsLoading} className="w-full sm:w-auto">
            {busy ? 'Saving…' : 'Save changes'}
          </Button>
        </form>
      </Card>

      <BrandLogoSettingsCard />
      <LauncherIconsSettingsCard />
      <PartnerBannersSettingsCard />
      <PostBookingFeedbackCard />
      <WallPanelComingSoonCard />
      <FeatureFlagsCard />
    </div>
  )
}
