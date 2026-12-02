import { getApiBaseUrl } from '../services/client'

/** Chuẩn hóa URL ảnh từ Backend (xử lý /uploads/... hoặc localhost trên thiết bị thật) */
export function resolveImageUri(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const backendOrigin = getApiBaseUrl().replace(/\/api\/?$/, '')
  if (trimmed.startsWith('/')) {
    return `${backendOrigin}${trimmed}`
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, backendOrigin)
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image')) {
    return trimmed
  }
  return null
}
