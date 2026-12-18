import type { HealthPayload } from './types'

// Deals struck with Lumpi: shape and status rules from SPECS.md §10.3.
export type DealMetric = 'steps' | 'sleep_hours' | 'bedtime' | 'workout_minutes'
export type DealStatus = 'open' | 'kept' | 'missed'

export interface Deal {
  id: string
  metric: DealMetric
  /** "HH:MM" for bedtime, a number for everything else. */
  target: number | string
  /** YYYY-MM-DD, the row in `days` that settles it. */
  day: string
  reward: string
  created_at: string
}

const STORAGE_KEY = 'lumpiDeals'
const REMOVED_KEY = 'lumpiRemovedDeals'
const MAX_DEALS = 10
const MAX_REMOVED = 100
const MAX_REWARD = 120
/** Plausible targets, the same as the backend accepts. What Lumpi agrees to is narrower. */
const TARGET_LIMITS = { steps: [1, 100_000], sleep_hours: [1, 16], workout_minutes: [1, 600] } as const

const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
}

function isTarget(metric: unknown, target: unknown): boolean {
  if (metric === 'bedtime') return isTime(target)
  if (metric !== 'steps' && metric !== 'sleep_hours' && metric !== 'workout_minutes') return false
  const [low, high] = TARGET_LIMITS[metric]
  if (typeof target !== 'number' || !(target >= low && target <= high)) return false
  return metric === 'sleep_hours' || Number.isInteger(target)
}

/** Plain text on one line. Invisible characters are out, except the joiner that emoji are built with. */
function isReward(v: unknown): v is string {
  if (typeof v !== 'string' || !v.trim() || [...v].length > MAX_REWARD) return false
  return !/[\p{C}\p{Zl}\p{Zp}]/u.test(v.replaceAll('\u200d', ''))
}

export const isTimestamp = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]{5,18}(Z|[+-][\d:]{4,6})?$/.test(v) && !Number.isNaN(Date.parse(v))

/**
 * Deals come from the room and from localStorage. Neither is trusted, so anything off-spec is
 * dropped. As strict as the backend (agent/lumpi/deals.py), because one bad stored deal would make
 * it refuse every call.
 */
export function parseDeal(value: unknown): Deal | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, metric, target, day, reward, created_at } = value as Record<string, unknown>
  if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return null
  if (!isTarget(metric, target) || !isDay(day) || !isReward(reward) || !isTimestamp(created_at)) return null
  return { id, metric: metric as DealMetric, target: target as number | string, day, reward, created_at }
}

/**
 * Adds a deal. It replaces an earlier one about the same thing on the same day, so striking it
 * again in another call renegotiates it. Oldest first, the last 10 are kept.
 */
export function addDeal(deals: Deal[], deal: Deal): Deal[] {
  const isReplaced = (d: Deal) => d.id === deal.id || (d.metric === deal.metric && d.day === deal.day)
  return [...deals.filter((d) => !isReplaced(d)), deal].slice(-MAX_DEALS)
}

/**
 * Adds the deals the server remembers, for example one struck on the phone. Of two about the same
 * thing the newer one wins. Returns the same array when nothing changed.
 */
export function mergeDeals(deals: Deal[], remembered: Deal[], removedIds: string[]): Deal[] {
  const merged = [...remembered.filter((d) => !removedIds.includes(d.id)), ...deals]
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .reduce<Deal[]>(addDeal, [])
  const isSame = merged.length === deals.length && merged.every((d, i) => d.id === deals[i].id)
  return isSame ? deals : merged
}

/** Deals the user removed here. The server still has them, so they must not come back. */
export function loadRemovedIds(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(REMOVED_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function saveRemovedIds(ids: string[]) {
  try {
    localStorage.setItem(REMOVED_KEY, JSON.stringify(ids.slice(-MAX_REMOVED)))
  } catch {
    /* Storage is full or blocked. */
  }
}

export function loadDeals(): Deal[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.reduce<Deal[]>((deals, item) => {
      const deal = parseDeal(item)
      return deal ? addDeal(deals, deal) : deals
    }, [])
  } catch {
    return []
  }
}

export function saveDeals(deals: Deal[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(deals))
  } catch {
    /* Storage is full or blocked: the deals still live for this visit. */
  }
}

/** Minutes since noon, so 23:30 counts as earlier than 00:30. */
function minutesSinceNoon(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h * 60 + m + 12 * 60) % (24 * 60)
}

/** What the watch recorded for this deal, or null while there is nothing to judge it by. */
export function dealResult(deal: Deal, data: HealthPayload): number | string | null {
  if (deal.metric === 'workout_minutes') {
    return (data.workouts ?? []).filter((w) => w.start.slice(0, 10) === deal.day).reduce((sum, w) => sum + w.minutes, 0)
  }
  return data.days.find((d) => d.date === deal.day)?.[deal.metric] ?? null
}

export function dealStatus(deal: Deal, data: HealthPayload): DealStatus {
  const result = dealResult(deal, data)
  const isOver = deal.day < data.today.date
  if (result === null) return isOver ? 'missed' : 'open'

  const met =
    deal.metric === 'bedtime'
      ? minutesSinceNoon(String(result)) <= minutesSinceNoon(String(deal.target))
      : Number(result) >= Number(deal.target)
  if (met) return 'kept'

  // A night is settled as soon as its row exists; steps and workouts have until the day ends.
  const isNight = deal.metric === 'sleep_hours' || deal.metric === 'bedtime'
  return isOver || isNight ? 'missed' : 'open'
}
