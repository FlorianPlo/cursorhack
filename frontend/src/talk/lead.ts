import { mean } from '../format'
import type { HealthPayload, Tamagotchi } from '../types'
import type { PastCall } from './memory'

// What Lumpi opens with before a call. It speaks as the user's own body: "I" is how it is, "we" is what to do.
// The limits are the ones that make the server call by itself (SPECS.md §12.4).
const SHORT_SLEEP_H = 5
const LESS_THAN_USUAL_H = 1.5
const DRAINED_BATTERY = 25
const BAD_SCORE = 50

export function bodyLead(data: HealthPayload, { score, state }: Tamagotchi): string {
  // A real watch can miss any of these.
  const { date, sleep_hours: sleep, body_battery: battery } = data.today as Partial<HealthPayload['today']>
  const usual = mean(data.days.filter((d) => d.date !== date && d.sleep_hours != null).map((d) => d.sleep_hours))
  const isDrained = battery != null && battery < DRAINED_BATTERY

  if (sleep != null && (sleep < SHORT_SLEEP_H || sleep <= usual - LESS_THAN_USUAL_H)) {
    return `I'm ${isDrained ? 'drained' : 'short on sleep'}: ${Number(sleep.toFixed(1))} h of sleep. One minute, and we make a plan.`
  }
  if (isDrained) return `I'm drained: body battery at ${battery}. One minute, and we plan a break.`
  if (score < BAD_SCORE) return `I'm having a rough day: health score ${score}. One minute, and we turn it around.`
  if (state === 'tired') return `I'm running low: health score ${score}. One minute, and we plan an easier evening.`
  if (state === 'happy') return `I'm in good shape: health score ${score}. One minute, and we put it to use.`
  return `I'm doing okay: health score ${score}. One minute, and we plan the rest of the day.`
}

/** Verbs a plan is likely to start with. Anything else is read as a thing, like "20 minute nap". */
const VERBS =
  /^(be|book|breathe|call|close|cook|cut|do|drink|eat|finish|get|go|have|head|keep|leave|lie|log|make|meditate|move|nap|put|read|rest|run|set|shower|sit|skip|sleep|start|stay|step|stop|stretch|switch|take|turn|walk|write) /i

/** "Take a nap" becomes "Did we take the nap?" */
export function planQuestion(what: string): string {
  const text = what.trim().replace(/[.!?\s]+$/, '')
  if (!VERBS.test(`${text} `)) return `${text[0].toUpperCase()}${text.slice(1)}: did we do it?`
  return `Did we ${text[0].toLowerCase()}${text.slice(1)}?`.replace(/^Did we take an? /, 'Did we take the ')
}

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** "Today 15:30", on the user's own clock. */
export function friendlyTime(iso: string, now: number): string {
  const date = new Date(iso)
  const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
  const daysAway = Math.round((midnight(date.getTime()) - midnight(now)) / 86_400_000)
  const day =
    daysAway === 0
      ? 'Today'
      : daysAway === 1
        ? 'Tomorrow'
        : daysAway === -1
          ? 'Yesterday'
          : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return `${day} ${clock(date)}`
}

/** "Today 15:30" while there is time, "Due since 15:30" after. */
export function planTime(checkAt: string, now: number): string {
  const time = friendlyTime(checkAt, now)
  if (Date.parse(checkAt) > now) return time
  return `Due since ${time.replace('Today ', '').replace('Yesterday', 'yesterday')}`
}

export const CALL_REASON: Record<PastCall['reason'], string> = {
  user: 'You called',
  follow_up: 'Checking on our plan',
  short_sleep: 'Short night',
  drained: 'Low battery',
  bad_day: 'Rough day',
}

/** What came out of a call, in one line. */
export function callResult({ outcome, summary, channel }: PastCall): string {
  if (outcome === 'no_answer') return 'Missed call'
  if (outcome === 'running') return channel === 'phone' ? 'On the phone now' : 'On the line now'
  return summary || (outcome === 'failed' ? "The call didn't go through" : 'No notes from this call')
}
