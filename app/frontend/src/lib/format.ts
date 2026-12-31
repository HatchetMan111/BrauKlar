/** Formatierung (de-DE) und Datumshelfer. */

export function formatNumber(value: string | number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || value === '') return '–'
  const num = Number(value)
  if (Number.isNaN(num)) return String(value)
  return num.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function formatInt(value: string | number | null | undefined): string {
  return formatNumber(value, 0)
}

export function formatEuro(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '–'
  const num = Number(value)
  if (Number.isNaN(num)) return String(value)
  return num.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '–'
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (match) return `${match[3]}.${match[2]}.${match[1]}`
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('de-DE')
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatShortDateTime(value: string | null | undefined): string {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function todayIso(): string {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10)
}

/** Wert für <input type="datetime-local"> in lokaler Zeit (YYYY-MM-DDTHH:MM). */
export function nowLocalInput(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}

export function localInputToIso(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString()
}

export function currentYear(): number {
  return new Date().getFullYear()
}

export function colorForStatus(status: string): string {
  switch (status) {
    case 'voll':
    case 'bezahlt':
    case 'abgefuellt':
      return 'badge-green'
    case 'zugestellt':
    case 'gaert':
    case 'gebraut':
      return 'badge-amber'
    case 'offen':
    case 'geplant':
      return 'badge-blue'
    case 'storniert':
      return 'badge-red'
    default:
      return 'badge-gray'
  }
}
