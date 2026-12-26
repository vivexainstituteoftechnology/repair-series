/** @typedef {{ id: string, name: string }} CategoryLite */

import {
  normalizeCsvHeader,
  parseBooleanCell,
  parseFirestoreTimestamp,
  resolveCategoryId,
} from './serviceCsvImport'

export const ADDITIONAL_SERVICE_CSV_FIELDS = [
  'id',
  'title',
  'description',
  'price',
  'categoryId',
  'category',
  'categoryName',
  'type',
  'status',
  'isActive',
  'createdAt',
  'updatedAt',
]

const ALLOWED = new Set(ADDITIONAL_SERVICE_CSV_FIELDS)

export function pickAdditionalServiceRow(row) {
  const out = {}
  if (!row || typeof row !== 'object') return out
  for (const key of Object.keys(row)) {
    const k = normalizeCsvHeader(key)
    if (ALLOWED.has(k)) out[k] = row[key]
  }
  return out
}

function safeNonNegNumber(value) {
  if (value == null || String(value).trim() === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

export function parseAdditionalServiceCsvRow(row, categories) {
  const r = pickAdditionalServiceRow(row)

  const idRaw = String(r.id ?? '').trim()
  const id = idRaw || null

  const title = String(r.title ?? '').trim()
  if (!title) return { ok: false, error: 'Missing title.' }

  const price = safeNonNegNumber(r.price)
  if (price == null) return { ok: false, error: 'Invalid price (use a non-negative number).' }

  const catName = r.category ?? r.categoryName
  let categoryId = String(r.categoryId ?? '').trim()
  if (!categoryId && catName != null && String(catName).trim() !== '') {
    categoryId = resolveCategoryId(catName, categories) || ''
  }
  if (!categoryId) return { ok: false, error: 'Missing categoryId (or resolvable category name).' }

  const status = String(r.status ?? '').trim().toLowerCase() === 'inactive' ? 'Inactive' : 'Active'
  const isActive =
    r.isActive != null && String(r.isActive).trim() !== ''
      ? parseBooleanCell(r.isActive)
      : status === 'Active'

  const payload = {
    title,
    description: String(r.description ?? '').trim(),
    price,
    categoryId,
    type: String(r.type ?? '').trim().toLowerCase() === 'secondary' ? 'Secondary' : 'Main',
    status,
    isActive,
  }

  const createdAt = parseFirestoreTimestamp(r.createdAt)
  const updatedAt = parseFirestoreTimestamp(r.updatedAt)
  if (createdAt) payload.createdAt = createdAt
  if (updatedAt) payload.updatedAt = updatedAt

  return { ok: true, id, payload }
}

export { normalizeCsvHeader }
