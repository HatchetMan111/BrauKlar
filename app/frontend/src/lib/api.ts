/** Dünner Fetch-Wrapper: JSON, CSRF-Cookie, klare Fehlermeldungen, Offline-Erkennung. */
export class ApiError extends Error {
  status: number
  details: Record<string, unknown> | null

  constructor(message: string, status: number, details: Record<string, unknown> | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

export function getCookie(name: string): string {
  const parts = document.cookie ? document.cookie.split('; ') : []
  for (const part of parts) {
    const index = part.indexOf('=')
    if (index > -1 && part.slice(0, index) === name) {
      return decodeURIComponent(part.slice(index + 1))
    }
  }
  return ''
}

function flattenErrors(data: unknown): string {
  if (!data) return ''
  if (typeof data === 'string') return data
  if (Array.isArray(data)) return data.map(flattenErrors).filter(Boolean).join(' ')
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>
    if (typeof obj.detail === 'string') return obj.detail
    const parts: string[] = []
    for (const [key, value] of Object.entries(obj)) {
      const text = flattenErrors(value)
      if (!text) continue
      if (key === 'non_field_errors' || key === 'detail') parts.push(text)
      else parts.push(`${key}: ${text}`)
    }
    return parts.join(' ')
  }
  return String(data)
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Unbekannter Fehler.'
}

interface FetchOptions {
  method?: string
  body?: unknown
  keepalive?: boolean
}

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = getCookie('csrftoken')
    if (token) headers['X-CSRFToken'] = token
  }

  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      keepalive: options.keepalive,
    })
  } catch {
    window.dispatchEvent(new Event('brauklar:net-error'))
    throw new ApiError('Server nicht erreichbar. Bitte Verbindung prüfen und erneut versuchen.', 0)
  }
  window.dispatchEvent(new Event('brauklar:net-ok'))

  if (response.status === 204) return undefined as T

  const contentType = response.headers.get('content-type') ?? ''
  let data: unknown = null
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null)
  } else {
    data = await response.text().catch(() => '')
  }

  if (!response.ok) {
    const message = flattenErrors(data) || `Anfrage fehlgeschlagen (HTTP ${response.status}).`
    if ((response.status === 401 || response.status === 403) && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('brauklar:auth-expired'))
    }
    const details = data && typeof data === 'object' ? (data as Record<string, unknown>) : null
    throw new ApiError(message, response.status, details)
  }
  return data as T
}

export const apiGet = <T>(path: string) => apiFetch<T>(path)
export const apiPost = <T>(path: string, body?: unknown) => apiFetch<T>(path, { method: 'POST', body: body ?? {} })
export const apiPut = <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'PUT', body })
export const apiPatch = <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'PATCH', body })
export const apiDelete = <T = void>(path: string) => apiFetch<T>(path, { method: 'DELETE' })

/** Entfernt gecachte API-Antworten (z. B. beim Logout oder Nutzerwechsel). */
export async function clearApiCache(): Promise<void> {
  try {
    if (!('caches' in window)) return
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.includes('brauklar-api')).map((key) => caches.delete(key)))
  } catch {
    /* Cache API nicht verfügbar – unkritisch */
  }
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0
}
