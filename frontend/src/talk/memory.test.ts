import { afterEach, describe, expect, it, vi } from 'vitest'
import { mergeDeals, type Deal } from '../deals'
import { bodyLead, callResult, planQuestion, planTime } from './lead'
import { duePlan, getMemory, parseMemory, phoneMe, type Memory, type PastCall } from './memory'

const plan = { id: 'p1', what: 'Take a nap', check_at: '2026-12-18T15:30:00+01:00', status: 'open', created_at: '2026-12-18T14:00:00.123456+01:00' }
const call = { id: 'c1', channel: 'phone', reason: 'short_sleep', started_at: '2026-12-18T14:00:00+01:00', ended_at: null, outcome: 'no_answer', summary: null }
const deal: Deal = { id: 'd1', metric: 'steps', target: 6000, day: '2026-12-18', reward: 'Sleep in', created_at: '2026-12-18T13:00:00Z' }

describe('parseMemory', () => {
  it('keeps what is in the contract and drops the rest', () => {
    const memory = parseMemory({
      calls: [call, { ...call, channel: 'fax' }, { ...call, started_at: 'soon' }, null],
      plans: [plan, { ...plan, what: ' ' }, { ...plan, status: 'later' }, { ...plan, check_at: 5 }],
      deals: [deal, { id: 'x' }],
      can_phone: 'yes',
    })
    expect(memory).toEqual({ calls: [{ ...call, summary: '' }], plans: [plan], deals: [deal], can_phone: false })
  })

  it.each([null, [], {}, 'x', { calls: {}, plans: [] }])('is null for %j', (body) => expect(parseMemory(body)).toBeNull())
})

describe('memory requests', () => {
  afterEach(() => void vi.unstubAllGlobals())
  const answer = (body: string, status: number) => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(body, { status }))
    vi.stubGlobal('fetch', fetch)
    return fetch
  }

  it('is null when index.html answers, and keeps the person out of the URL', async () => {
    const fetch = answer('<!doctype html>', 200)
    expect(await getMemory()).toBeNull()
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/talk/memory')
    expect((init.headers as Record<string, string>)['X-Lumpi-Person']).toMatch(/^[0-9a-f]{32}$/)
  })

  it("shows the server's message when the phone can't ring", async () => {
    answer('{"error":"busy","message":"We are already talking."}', 429)
    await expect(phoneMe()).rejects.toThrow('We are already talking.')
    answer('{"call_id":"c9"}', 202)
    expect(await phoneMe()).toBe('c9')
  })
})

describe('mergeDeals', () => {
  const later = { ...deal, id: 'd2', created_at: '2026-12-18T14:00:00Z' }

  it('adds phone deals, lets the newer one win, and leaves removed ones out', () => {
    expect(mergeDeals([], [deal], [])).toEqual([deal])
    expect(mergeDeals([later], [deal], [])).toEqual([later])
    expect(mergeDeals([deal], [later], [])).toEqual([later])
    expect(mergeDeals([], [deal], ['d1'])).toEqual([])
  })

  it('changes nothing the second time, also with more deals than are kept', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ ...deal, id: `m${i}`, day: `2026-12-${String(i + 1).padStart(2, '0')}`, created_at: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00Z` }))
    const once = mergeDeals([], many, [])
    expect(once).toHaveLength(10)
    expect(mergeDeals(once, many, [])).toBe(once)
  })
})

describe('what Lumpi opens with', () => {
  const lead = (today: object, score = 80, usual = 7) =>
    bodyLead(
      { today: { date: '2026-12-18', sleep_hours: 7, body_battery: 60, ...today }, days: [{ date: '2026-12-17', sleep_hours: usual }], workouts: [] } as never,
      { score, state: score >= 85 ? 'happy' : score >= 70 ? 'okay' : score >= 50 ? 'tired' : 'sick' },
    )

  it('leads with the most pressing thing', () => {
    expect(lead({ sleep_hours: 4.1, body_battery: 17 }, 40)).toBe("I'm drained: 4.1 h of sleep. One minute, and we make a plan.")
    expect(lead({ sleep_hours: 6.5 }, 80, 8)).toContain('short on sleep: 6.5 h')
    expect(lead({ body_battery: 24 })).toContain('body battery at 24')
    expect(lead({}, 49)).toContain('rough day')
    expect(lead({ sleep_hours: 5, body_battery: 25 }, 70, 6)).toContain('doing okay')
    expect(lead({ sleep_hours: null, body_battery: null }, 90)).toContain('good shape')
  })

  it.each([
    ['Take a 20 minute nap.', 'Did we take the 20 minute nap?'],
    ['nap', 'Did we nap?'],
    ['go for a walk', 'Did we go for a walk?'],
    ['20 minute nap', '20 minute nap: did we do it?'],
  ])('asks about "%s"', (what, question) => expect(planQuestion(what)).toBe(question))

  it('asks only about plans that are due', () => {
    const memory = { calls: [], plans: [plan], deals: [], can_phone: false } as Memory
    const at = Date.parse(plan.check_at)
    expect(duePlan(memory, at - 1)).toBeUndefined()
    expect(duePlan(memory, at)?.id).toBe('p1')
  })

  it('puts times in plain words', () => {
    const now = new Date(2026, 11, 18, 16, 0).getTime()
    const at = (day: number, h: number, m: number) => planTime(new Date(2026, 11, day, h, m).toISOString(), now)
    expect(at(18, 17, 30)).toBe('Today 17:30')
    expect(at(19, 9, 0)).toBe('Tomorrow 09:00')
    expect(at(18, 15, 30)).toBe('Due since 15:30')
    expect(at(17, 15, 30)).toBe('Due since yesterday 15:30')
  })

  it('shows nobody picking up as a missed call', () => {
    expect(callResult({ ...call, summary: '' } as PastCall)).toBe('Missed call')
  })
})
