const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** "2026-12-17" → "Thu 17" */
export function dayLabel(iso: string): string {
  const d = parseLocalDate(iso)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()}`
}

/** "2026-12-17 20:20:00" → "Thu 17 Dec · 20:20" */
export function workoutDate(start: string): string {
  const d = parseLocalDate(start)
  const time = start.match(/[ T](\d{2}:\d{2})/)?.[1]
  const base = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
  return time ? `${base} · ${time}` : base
}

/** Wall-clock HH:MM as written in the timestamp, so the badge matches the data's own time zone. */
export function clockTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const m = iso.match(/T(\d{2}:\d{2})/)
  if (m) return m[1]
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toTimeString().slice(0, 5)
}

export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  if (h === 0) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}

export function workoutType(type: string): string {
  const s = type.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export const num = (n: number, digits = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
