import { parseDeal, type Deal } from '../deals'
import { parsePlan, type Plan } from './memory'

/** The cards Lumpi can point at. Ids match the cards on the dashboard (SPECS.md §10.5). */
export const FOCUS_SECTIONS = ['sleep', 'steps', 'heart', 'hrv', 'stress', 'body-battery', 'workouts', 'squat'] as const
export type FocusSection = (typeof FOCUS_SECTIONS)[number]

export type LumpiEvent =
  | { type: 'deal'; deal: Deal }
  | { type: 'focus'; section: FocusSection }
  | { type: 'error' }
  | { type: 'plan'; plan: Plan }
  | { type: 'ended'; reason: 'time_limit' | 'finished' }

/** Parses one `lumpi.event` message. Returns null for anything that isn't in the contract. */
export function parseLumpiEvent(text: string): LumpiEvent | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const event = raw as Record<string, unknown>
  switch (event.type) {
    case 'deal': {
      const deal = parseDeal(event.deal)
      return deal && { type: 'deal', deal }
    }
    case 'plan': {
      const plan = parsePlan(event.plan)
      return plan && { type: 'plan', plan }
    }
    case 'focus': {
      const section = FOCUS_SECTIONS.find((s) => s === event.section)
      return section ? { type: 'focus', section } : null
    }
    case 'error':
      return event.code === 'voice_unavailable' ? { type: 'error' } : null
    case 'ended':
      return event.reason === 'time_limit' || event.reason === 'finished' ? { type: 'ended', reason: event.reason } : null
    default:
      return null
  }
}
