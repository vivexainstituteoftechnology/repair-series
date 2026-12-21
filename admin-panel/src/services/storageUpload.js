import { auth } from '../firebase/config'

const MAX_EDGE = 1920
const QUALITY = 0.82
const MAX_BYTES = 4 * 1024 * 1024
const MAX_GIF_BYTES = 12 * 1024 * 1024

function cloudinaryConfig() {
  return {
    cloudName: String(import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim(),
    uploadPreset: String(import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim(),
  }
}

export function isStorageConfigured() {
  const { cloudName, uploadPreset } = cloudinaryConfig()
  return Boolean(cloudName && uploadPreset)
}

export function isGifMedia(fileOrUrl) {
  if (!fileOrUrl) return false
  if (typeof fileOrUrl === 'string') {
    const clean = fileOrUrl.split('?')[0].toLowerCase()
    return clean.endsWith('.gif') || fileOrUrl.toLowerCase().includes('.gif?') || fileOrUrl.toLowerCase().includes('format=gif')
  }
  return fileOrUrl.type === 'image/gif' || /\.gif$/i.test(fileOrUrl.name || '')
}

export function normalizeMediaUrl(raw) {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (!s) return ''
  if (s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('/')) return s
  if (/^http:\/\//i.test(s)) {
    const lower = s.toLowerCase()
    if (
      lower.includes('res.cloudinary.com') ||
      lower.includes('firebasestorage.googleapis.com') ||
      lower.includes('storage.googleapis.com') ||
      lower.includes('lh3.googleusercontent.com') ||
      lower.includes('images.unsplash.com')
    ) {
      return `https://${s.slice(7)}`
    }
  }
  return s
}

export function getOptimizedImageUrl(url) {
  const clean = normalizeMediaUrl(url)
  if (!clean?.includes('/upload/')) return clean
  // Preserve animated GIF without f_auto conversion so animation frames are never flattened
  if (isGifMedia(clean)) return clean
  if (/\/upload\/(?:[^/]*f_auto|,f_auto)/.test(clean)) return clean
  return clean.replace('/upload/', '/upload/f_auto,q_auto/')
}

async function compressImageFile(file) {
  // Never re-encode animated GIFs to static WebP canvas
  if (isGifMedia(file)) return file

  if (typeof createImageBitmap !== 'function') return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    return file
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', QUALITY))
  if (!blob) return file
  const name = String(file.name || 'image').replace(/\.[a-z0-9]+$/i, '.webp')
  return new File([blob], name, { type: 'image/webp' })
}

export async function uploadMedia(file, uploadOptions = {}) {
  if (!file) return ''
  const { cloudName, uploadPreset } = cloudinaryConfig()
  if (!cloudName || !uploadPreset) {
    throw new Error(
      'Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET for image upload.',
    )
  }
  if (!auth?.currentUser) throw new Error('Please sign in as admin.')

  const isGif = isGifMedia(file)
  const prepared = isGif ? file : await compressImageFile(file)
  const maxBytes = isGif ? MAX_GIF_BYTES : MAX_BYTES
  if (prepared.size > maxBytes) {
    throw new Error(
      isGif
        ? 'GIF must be 12 MB or smaller.'
        : 'Image must be 4 MB or smaller after compression.',
    )
  }

  const form = new FormData()
  form.append('file', prepared)
  form.append('upload_preset', uploadPreset)
  if (uploadOptions && typeof uploadOptions.folder === 'string' && uploadOptions.folder.trim()) {
    form.append('folder', uploadOptions.folder.trim())
  }

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: form,
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.error ||
      `Cloudinary upload failed (${response.status}).`
    throw new Error(message)
  }
  const url = String(payload.secure_url || '').trim()
  if (!url) throw new Error('Cloudinary did not return an image URL.')
  return url
}

export async function deleteStoredFile() {
  // Direct Cloudinary unsigned uploads are not deleted through our backend.
}

export const uploadToCloudinary = uploadMedia
export const isCloudinaryConfigured = isStorageConfigured
