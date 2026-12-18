import { isTimestamp, parseDeal, type Deal } from '../deals'
import { getPerson } from '../person'
import { requestJson, serverMessage, TalkError } from './api'

// What Lumpi remembers between calls: shapes and routes from SPECS.md §12.3.
const CHANNELS = ['web', 'phone'] as const
const REASONS = ['user', 'follow_up', 'short_sleep', 'drained', 'bad_day'] as const
const OUTCOMES = ['running', 'done', 'no_answer', 'failed'] as const
const PLAN_STATUSES = ['open', 'done', 'missed'] as const

export interface PastCall {
  id: string
  channel: (typeof CHANNELS)[number]
  reason: (typeof REASONS)[number]
  started_at: string
  ended_at: string | null
  outcome: (typeof OUTCOMES)[number]
  summary: string
}

export interface Plan {
  id: string
  what: string
  /** When Lumpi asks whether it happened. */
  check_at: string
  status: (typeof PLAN_STATUSES)[number]
  created_at: string
}

export interface Memory {
  calls: PastCall[]
  plans: Plan[]
  deals: Deal[]
  can_phone: boolean
}

export const NO_MEMORY: Memory = { calls: [], plans: [], deals: [], can_phone: false }

const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v)
const oneOf = <T extends string>(options: readonly T[], v: unknown): T | undefined => options.find((o) => o === v)

export function parsePlan(value: unknown): Plan | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, what, check_at, status: rawStatus, created_at } = value as Record<string, unknown>
  const status = oneOf(PLAN_STATUSES, rawStatus)
  if (!isId(id) || typeof what !== 'string' || !what.trim() || !status) return null
  if (!isTimestamp(check_at) || !isTimestamp(created_at)) return null
  return { id, what: what.trim(), check_at, status, created_at }
}

function parseCall(value: unknown): PastCall | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const { id, started_at, ended_at = null, summary } = raw
  const channel = oneOf(CHANNELS, raw.channel)
  const reason = oneOf(REASONS, raw.reason)
  const outcome = oneOf(OUTCOMES, raw.outcome)
  if (!isId(id) || !channel || !reason || !outcome || !isTimestamp(started_at)) return null
  if (ended_at !== null && !isTimestamp(ended_at)) return null
  if (summary != null && typeof summary !== 'string') return null
  return { id, channel, reason, started_at, ended_at, outcome, summary: summary?.trim() ?? '' }
}

function parseList<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
  return Array.isArray(value) ? value.map(parse).filter((item) => item !== null) : []
}

/** Drops entries that are off-spec. Null when this isn't an answer from the memory API at all. */
export function parseMemory(body: unknown): Memory | null {
  if (typeof body !== 'object' || body === null) return null
  const { calls, plans, deals, can_phone } = body as Record<string, unknown>
  if (!Array.isArray(calls) || !Array.isArray(plans)) return null
  return {
    calls: parseList(calls, parseCall),
    plans: parseList(plans, parsePlan),
    deals: parseList(deals, parseDeal),
    can_phone: can_phone === true,
  }
}

export const hasContent = (memory: Memory) => memory.calls.length > 0 || memory.plans.some((p) => p.status === 'open')

/** Whether there is anything for the memory card to say. */
export const showsMemory = (memory: Memory | null): memory is Memory =>
  memory !== null && (memory.can_phone || hasContent(memory))

const byCheckTime = (a: Plan, b: Plan) => Date.parse(a.check_at) - Date.parse(b.check_at)

export const openPlans = ({ plans }: Memory): Plan[] => plans.filter((p) => p.status === 'open').sort(byCheckTime)

/** The plan to ask about now, the longest overdue one first. */
export const duePlan = (memory: Memory, now: number): Plan | undefined =>
  openPlans(memory).find((p) => Date.parse(p.check_at) <= now)

export const withPlan = (memory: Memory, plan: Plan): Memory => ({
  ...memory,
  plans: [...memory.plans.filter((p) => p.id !== plan.id), plan],
})

const asPerson = (init: RequestInit = {}): RequestInit => ({
  cache: 'no-store',
  ...init,
  headers: { ...init.headers, 'X-Lumpi-Person': getPerson() },
})

/** Null when there is no memory to reach: static hosting, an older backend, no connection. */
export async function getMemory(): Promise<Memory | null> {
  try {
    const { ok, body } = await requestJson('/api/talk/memory', asPerson(), 8_000)
    return ok ? parseMemory(body) : null
  } catch {
    return null
  }
}

async function send(url: string, init: RequestInit, failed: string) {
  const answer = await requestJson(url, asPerson(init), 15_000).catch(() => {
    throw new TalkError('No connection to Lumpi. Check your internet and try again.')
  })
  if (!answer.ok) throw new TalkError(serverMessage(answer.body) ?? failed)
  return answer.body
}

export async function settlePlan(id: string, status: 'done' | 'missed'): Promise<Plan> {
  const failed = "Couldn't save that. Try again in a moment."
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }
  const plan = parsePlan(await send(`/api/talk/plans/${encodeURIComponent(id)}`, init, failed))
  if (!plan) throw new TalkError(failed)
  return plan
}

/** Rings the owner's phone. Returns the id of the call. */
export async function phoneMe(): Promise<string> {
  const failed = "Couldn't call your phone. Try again in a moment."
  const body = await send('/api/talk/phone', { method: 'POST' }, failed)
  if (!isId(body?.call_id)) throw new TalkError(failed)
  return body.call_id
}

export async function forget(): Promise<void> {
  await send('/api/talk/memory', { method: 'DELETE' }, "Couldn't delete that. Try again in a moment.")
}
