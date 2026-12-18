export type ChallengePeriod = 'week' | 'month'

export interface Challenge {
  periodLabel: string
  goalLabel: string
  current: number
  goal: number
  unit: string
  reward: string
}

export interface LeaderboardEntry {
  id: string
  name: string
  steps: number
  color: string
  isYou?: boolean
}

export interface Spot {
  id: string
  name: string
  blurb: string
  distanceLabel: string
  badgeName: string
  /** Map coordinates in viewBox 0–400 × 0–280 */
  x: number
  y: number
  pinColor: string
}

export interface Badge {
  id: string
  name: string
  collected: boolean
}

export const challenges: Record<ChallengePeriod, Challenge> = {
  week: {
    periodLabel: 'This week · ends Sunday',
    goalLabel: '50,000 steps together',
    current: 31400,
    goal: 50000,
    unit: 'steps',
    reward: 'Squad badge + a scarf for your pet',
  },
  month: {
    periodLabel: 'This month · ends the 31st',
    goalLabel: 'Sleep 7 h on 20 nights',
    current: 41,
    goal: 80,
    unit: 'nights',
    reward: 'Golden pillow badge + pet sleeps in a hammock',
  },
}

export const leaderboard: LeaderboardEntry[] = [
  { id: 'mara', name: 'Mara', steps: 10240, color: '#7EC8E3' },
  { id: 'jonas', name: 'Jonas', steps: 9810, color: '#F0A35E' },
  { id: 'you', name: 'You', steps: 7420, color: '#C8F25A', isYou: true },
  { id: 'lea', name: 'Lea', steps: 3930, color: '#D4A5FF' },
]

export const spots: Spot[] = [
  {
    id: 'prater',
    name: 'Prater Hauptallee',
    blurb: 'Run meetup Sat 10:00 · 3 friends going',
    distanceLabel: '1.2 km',
    badgeName: 'Runner',
    x: 118,
    y: 168,
    pinColor: '#FF8A65',
  },
  {
    id: 'stadtpark',
    name: 'Stadtpark',
    blurb: 'Sunrise stretch Sun 08:00',
    distanceLabel: '600 m',
    badgeName: 'Early bird',
    x: 248,
    y: 132,
    pinColor: '#C8F25A',
  },
  {
    id: 'donaukanal',
    name: 'Donaukanal steps',
    blurb: 'Walk 2 km along the canal',
    distanceLabel: '300 m',
    badgeName: 'Canal',
    x: 302,
    y: 198,
    pinColor: '#7EC8E3',
  },
]

export const badges: Badge[] = [
  { id: 'runner', name: 'Runner', collected: true },
  { id: 'early-bird', name: 'Early bird', collected: true },
  { id: 'canal', name: 'Canal', collected: true },
  { id: 'sunrise', name: 'Sunrise', collected: false },
  { id: 'bridge', name: 'Bridge', collected: false },
  { id: 'forest', name: 'Forest', collected: false },
  { id: 'market', name: 'Market', collected: false },
  { id: 'hill', name: 'Hill', collected: false },
  { id: 'night', name: 'Night owl', collected: false },
  { id: 'squad', name: 'Squad', collected: false },
  { id: 'river', name: 'River', collected: false },
  { id: 'park', name: 'Park', collected: false },
]

export function challengeProgress(c: Challenge) {
  const pct = Math.round((c.current / c.goal) * 100)
  return { pct, clamped: Math.max(0, Math.min(100, pct)) }
}

export function formatChallengeCount(n: number, unit: string) {
  if (unit === 'steps') return n.toLocaleString('en-US')
  return String(n)
}

/** Teaser line for the dashboard — derived from this mock, never hard-coded elsewhere. */
export function squadTeaserCopy() {
  const week = challenges.week
  const { pct } = challengeProgress(week)
  const collected = badges.filter((b) => b.collected).length
  return {
    pct,
    goal: week.goal,
    spotsNear: spots.length,
    badgesCollected: collected,
    badgesTotal: badges.length,
    line: `Your squad is at ${pct}% of this week's ${week.goal.toLocaleString('en-US')} steps. ${spots.length} spots near you, ${collected} of ${badges.length} badges collected.`,
  }
}
