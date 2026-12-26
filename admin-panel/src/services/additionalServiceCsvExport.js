import Papa from 'papaparse'
import { downloadCsv } from '../utils/helpers'

export const ADDITIONAL_SERVICE_CSV_COLUMNS = [
  'id',
  'title',
  'description',
  'price',
  'categoryId',
  'categoryName',
  'type',
  'status',
  'isActive',
]

/**
 * @param {object} row — doc with id, title, price, categoryId
 * @param {Record<string, string>} [categoryMap]
 */
export function additionalServiceToCsvRow(row, categoryMap = {}) {
  const price = Number(row?.price ?? 0)
  const categoryId = String(row?.categoryId ?? '').trim()
  const status = String(row?.status || 'Active') === 'Inactive' ? 'Inactive' : 'Active'
  return {
    id: row?.id ?? '',
    title: String(row?.title ?? '').trim(),
    description: String(row?.description ?? '').trim(),
    price: Number.isFinite(price) ? String(price) : '0',
    categoryId,
    categoryName: categoryMap[categoryId] || String(row?.categoryName ?? '').trim(),
    type: String(row?.type || 'Main') === 'Secondary' ? 'Secondary' : 'Main',
    status,
    isActive: row?.isActive === false || status === 'Inactive' ? 'false' : 'true',
  }
}

export function buildAdditionalServiceExportRows(rows, categoryMap = {}) {
  return (rows || []).map((r) => additionalServiceToCsvRow(r, categoryMap))
}

export function exportAdditionalServicesCsv(filename, rows, categoryMap = {}) {
  const data = buildAdditionalServiceExportRows(rows, categoryMap)
  const csv = Papa.unparse(data, { columns: ADDITIONAL_SERVICE_CSV_COLUMNS, quotes: true })
  downloadCsv(filename, csv)
}
