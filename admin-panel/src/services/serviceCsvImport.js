/** @typedef {{ id: string, name: string }} CategoryLite */

import { Timestamp } from 'firebase/firestore'

/** Only these CSV columns are read; all others are ignored. */
export const SERVICE_CSV_ALLOWED_FIELDS = [
  'id',
  'serviceId',
  'slug',
  'description',
  'visitingCharge',
  'detailImage',
  'homeImage',
  'updatedAt',
  'listImage',
  'duration',
  'name',
  'variations',
  'hasVariations',
  'categoryId',
  'category',
  'categoryName',
  'serviceTypeId',
  'serviceType',
  'serviceTypeName',
  'serviceCategoryId',
  'serviceCategory',
  'serviceCategoryName',
  'title',
  'revisitDays',
  'revisitPolicy',
  'displayOrder',
  'image',
  'imageSource',
  'createdAt',
  'extraPoint',
  'brands',
  'price',
  'originalPrice',
  'status',
  'isActive',
  'previewStatus',
  'processSteps',
  'keyPoints',
  'imageUrl',
  'additionalServices',
]

const ALLOWED = new Set(SERVICE_CSV_ALLOWED_FIELDS)

const newVariationId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `var-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

export function normalizeCsvHeader(h) {
  return String(h || '')
    .trim()
    .replace(/^\ufeff/, '')
}

/**
 * Keep only approved columns (ignore title, tags, etc.).
 * @param {Record<string, string>} row
 */
export function pickWhitelistedRow(row) {
  const out = {}
  if (!row || typeof row !== 'object') return out
  for (const key of Object.keys(row)) {
    const k = normalizeCsvHeader(key)
    if (ALLOWED.has(k)) out[k] = row[key]
  }
  return out
}

export function parseBooleanCell(value) {
  if (value == null || value === '') return false
  const s = String(value).trim().toLowerCase()
  return s === 'true' || s === 'yes' || s === '1' || s === 'y'
}

export function resolveCategoryId(raw, categories) {
  const v = String(raw ?? '').trim()
  if (!v || !Array.isArray(categories)) return null
  const byId = categories.find((c) => c.id === v)
  if (byId) return byId.id
  const lower = v.toLowerCase()
  const byName = categories.find((c) => String(c.name || c.title || '').trim().toLowerCase() === lower)
  return byName ? byName.id : null
}

export function resolveServiceTypeId(raw, serviceTypes) {
  const v = String(raw ?? '').trim()
  if (!v || !Array.isArray(serviceTypes)) return null
  const byId = serviceTypes.find((t) => t.id === v)
  if (byId) return byId.id
  const lower = v.toLowerCase()
  const byName = serviceTypes.find((t) => String(t.title || t.name || '').trim().toLowerCase() === lower)
  return byName ? byName.id : null
}

export function resolveServiceCategoryId(raw, serviceCategories) {
  const v = String(raw ?? '').trim()
  if (!v || !Array.isArray(serviceCategories)) return null
  const byId = serviceCategories.find((sc) => sc.id === v)
  if (byId) return byId.id
  const lower = v.toLowerCase()
  const byName = serviceCategories.find((sc) => String(sc.title || sc.name || '').trim().toLowerCase() === lower)
  return byName ? byName.id : null
}

function safeNonNegNumber(value, fallback = 0) {
  if (value == null || String(value).trim() === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return fallback
  return n
}

/** Safe JSON array: invalid / null / non-array → []. Never throws. */
export function tryParseJsonArray(raw) {
  if (raw == null || String(raw).trim() === '') return []
  try {
    const v = JSON.parse(String(raw).trim())
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** Firestore Timestamp or null (invalid / empty). */
export function parseFirestoreTimestamp(value) {
  if (value == null || String(value).trim() === '') return null
  const s = String(value).trim()
  const asNum = Number(s)
  if (Number.isFinite(asNum) && asNum > 0 && String(Math.floor(asNum)) === s) {
    const d = new Date(asNum)
    return Number.isNaN(d.getTime()) ? null : Timestamp.fromDate(d)
  }
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : Timestamp.fromDate(d)
}

function normalizeVariationsLoose(raw) {
  const arr = tryParseJsonArray(raw)
  const out = []
  for (let i = 0; i < arr.length; i += 1) {
    const v = arr[i]
    if (!v || typeof v !== 'object') continue
    const title = String(v.title ?? v.name ?? '').trim()
    const price = Number(v.price)
    if (!title || !Number.isFinite(price) || price < 0) continue
    const image = String(v.image ?? v.imageUrl ?? '').trim()
    const id = String(v.id ?? v.variationId ?? '').trim() || newVariationId()
    const status = String(v.status ?? 'Active').trim() || 'Active'
    const originalPrice = Number(v.originalPrice)
    const duration = Number(v.duration)
    out.push({
      id,
      title,
      name: title,
      tagline: String(v.tagline ?? '').trim(),
      description: String(v.description ?? '').trim(),
      price,
      originalPrice: Number.isFinite(originalPrice) && originalPrice > 0 ? originalPrice : null,
      duration: Number.isFinite(duration) && duration > 0 ? duration : null,
      image,
      imageUrl: image,
      status,
      displayOrder: Number.isFinite(Number(v.displayOrder)) ? Number(v.displayOrder) : i + 1,
    })
  }
  return out
}

function normalizeBrandsLoose(raw) {
  const arr = tryParseJsonArray(raw)
  const out = []
  for (const b of arr) {
    if (typeof b === 'string') {
      const t = b.trim()
      if (t) out.push(t)
    } else if (b && typeof b === 'object' && b.name != null) {
      const t = String(b.name).trim()
      if (t) out.push(t)
    }
  }
  return out
}

function normalizeProcessStepsLoose(raw) {
  const arr = tryParseJsonArray(raw)
  const out = []
  for (const s of arr) {
    if (!s || typeof s !== 'object') continue
    const title = String(s.title || '').trim()
    const description = String(s.description || '').trim()
    if (!title && !description) continue
    const rawImg = s.image
    const image =
      rawImg == null || String(rawImg).trim() === '' ? null : String(rawImg).trim()
    out.push({ title, description, image })
  }
  return out
}

function normalizeKeyPointsLoose(raw) {
  const arr = tryParseJsonArray(raw)
  const out = []
  for (const x of arr) {
    const s = String(x ?? '').trim()
    if (s) out.push(s)
  }
  return out
}

function normalizeAdditionalServicesLoose(raw) {
  const arr = tryParseJsonArray(raw)
  const out = []
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue
    const name = String(item.serviceName ?? item.name ?? item.title ?? '').trim()
    const price = Number(item.price ?? item.amount ?? 0)
    if (!name) continue
    if (!Number.isFinite(price) || price < 0) continue
    const row = { serviceName: name, price }
    if (item.id != null && String(item.id).trim()) row.id = String(item.id).trim()
    if (item.additionalServiceId != null && String(item.additionalServiceId).trim()) {
      row.additionalServiceId = String(item.additionalServiceId).trim()
    }
    if (item.title != null && String(item.title).trim()) row.title = String(item.title).trim()
    if (item.categoryId != null && String(item.categoryId).trim()) row.categoryId = String(item.categoryId).trim()
    if (item.itemKind != null && String(item.itemKind).trim()) row.itemKind = String(item.itemKind).trim()
    if (item.imageUrl != null && String(item.imageUrl).trim()) row.imageUrl = String(item.imageUrl).trim()
    if (item.approvalStatus != null) row.approvalStatus = String(item.approvalStatus)
    if (item.description != null && String(item.description).trim())
      row.description = String(item.description).trim()
    out.push(row)
  }
  return out
}

function tryParseJsonObject(raw) {
  if (raw == null || String(raw).trim() === '') return null
  try {
    const v = JSON.parse(String(raw).trim())
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

/**
 * Required: id, name, and categoryId (directly or via resolvable `category`).
 * All other supported fields optional with safe defaults.
 * Variations: if `hasVariations` is true, parsed array replaces the service `variations` field entirely (no merge / no duplicates).
 *
 * @param {Record<string, string>} row — raw CSV row (any columns; non-whitelisted ignored)
 * @param {CategoryLite[]} categories
 * @param {object} [options]
 * @param {Array} [options.serviceTypes]
 * @param {Array} [options.serviceCategories]
 * @returns {{ ok: true, id: string, payload: Record<string, unknown>, variationCount: number } | { ok: false, error: string }}
 */
export function parseServiceCsvRow(row, categories, options = {}) {
  const r = pickWhitelistedRow(row)

  const id = String(r.id ?? r.serviceId ?? '').trim()
  if (!id) return { ok: false, error: 'Missing id / serviceId.' }

  const name = String(r.name ?? r.title ?? '').trim()
  if (!name) return { ok: false, error: 'Missing name.' }

  const catNameCandidate = r.category ?? r.categoryName
  let categoryId = String(r.categoryId ?? '').trim()
  if (!categoryId && catNameCandidate != null && String(catNameCandidate).trim() !== '') {
    categoryId = resolveCategoryId(catNameCandidate, categories) || ''
  }
  if (!categoryId) return { ok: false, error: 'Missing categoryId (or resolvable category name).' }

  const serviceTypes = options.serviceTypes || []
  const serviceCategories = options.serviceCategories || []

  // Resolve serviceTypeId
  const typeNameCandidate = r.serviceType ?? r.serviceTypeName
  let serviceTypeId = String(r.serviceTypeId ?? '').trim()
  if (!serviceTypeId && typeNameCandidate != null && String(typeNameCandidate).trim() !== '') {
    serviceTypeId = resolveServiceTypeId(typeNameCandidate, serviceTypes) || ''
  }
  if (!serviceTypeId) {
    const foundCat = (categories || []).find((c) => c.id === categoryId)
    if (foundCat?.serviceTypeId) {
      serviceTypeId = foundCat.serviceTypeId
    }
  }

  // Resolve serviceCategoryId
  const scNameCandidate = r.serviceCategory ?? r.serviceCategoryName
  let serviceCategoryId = String(r.serviceCategoryId ?? '').trim()
  if (!serviceCategoryId && scNameCandidate != null && String(scNameCandidate).trim() !== '') {
    serviceCategoryId = resolveServiceCategoryId(scNameCandidate, serviceCategories) || ''
  }

  let hasVariations = parseBooleanCell(r.hasVariations)
  let variations = normalizeVariationsLoose(r.variations)
  if (!hasVariations && variations.length > 0) {
    hasVariations = true
  }

  const price = hasVariations ? 0 : safeNonNegNumber(r.price, 0)
  const visitingCharge = safeNonNegNumber(r.visitingCharge, 0)
  const duration = safeNonNegNumber(r.duration, 0)
  const revisitDays =
    r.revisitDays != null && String(r.revisitDays).trim() !== ''
      ? safeNonNegNumber(r.revisitDays, 30)
      : 30
  const displayOrder =
    r.displayOrder != null && String(r.displayOrder).trim() !== ''
      ? safeNonNegNumber(r.displayOrder, 0)
      : 0

  const homeImage = String(r.homeImage ?? '').trim() || String(r.imageUrl ?? '').trim()
  const imageUrl = String(r.imageUrl ?? '').trim() || homeImage
  const listImage = String(r.listImage ?? '').trim() || homeImage
  const detailImage = String(r.detailImage ?? '').trim() || homeImage

  const description = String(r.description ?? '').trim()
  const extraPoint = String(r.extraPoint ?? '').trim()
  const statusRaw = String(r.status ?? '').trim()
  const status = statusRaw || 'Active'

  const brands = normalizeBrandsLoose(r.brands)
  const processSteps = normalizeProcessStepsLoose(r.processSteps)
  const keyPoints = normalizeKeyPointsLoose(r.keyPoints)
  const additionalServices = normalizeAdditionalServicesLoose(r.additionalServices)
  const revisitPolicy = tryParseJsonObject(r.revisitPolicy)

  const slug = String(r.slug ?? '').trim()
  const originalPriceRaw =
    r.originalPrice != null && String(r.originalPrice).trim() !== ''
      ? Number(r.originalPrice)
      : null
  const originalPrice =
    originalPriceRaw != null && Number.isFinite(originalPriceRaw) && originalPriceRaw >= 0
      ? originalPriceRaw
      : null
  const isActive =
    r.isActive != null && String(r.isActive).trim() !== ''
      ? parseBooleanCell(r.isActive)
      : status.toLowerCase() !== 'inactive'
  const previewStatus = String(r.previewStatus ?? '').trim()

  const payload = {
    name,
    title: name,
    ...(slug ? { slug } : {}),
    description,
    keyPoints,
    hasVariations,
    variations: hasVariations ? variations : [],
    price,
    ...(originalPrice != null ? { originalPrice } : {}),
    visitingCharge,
    duration,
    revisitDays,
    ...(revisitPolicy ? { revisitPolicy } : {}),
    displayOrder,
    categoryId,
    serviceTypeId,
    serviceCategoryId,
    extraPoint,
    imageUrl,
    homeImage,
    listImage,
    detailImage,
    brands,
    processSteps,
    status,
    isActive,
    ...(previewStatus ? { previewStatus } : {}),
    additionalServices,
  }

  const createdAt = parseFirestoreTimestamp(r.createdAt)
  const updatedAt = parseFirestoreTimestamp(r.updatedAt)
  if (createdAt) payload.createdAt = createdAt
  if (updatedAt) payload.updatedAt = updatedAt

  const variationCount = hasVariations ? variations.length : 0

  return { ok: true, id, payload, variationCount }
}
