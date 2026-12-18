import type { HealthPayload, PetState, Tamagotchi } from '../types'

// Mirrors the backend rule in SPECS.md §9 so the mock pet lands in the same state.
const WEIGHTS = { sleep: 0.35, activity: 0.25, heart: 0.2, stress: 0.15, other: 0.05 }

const clamp = (v: number) => Math.max(0, Math.min(100, v))
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function inSleepWindow(nowMin: number, bedtime: string, wake: string): boolean {
  const start = toMinutes(bedtime)
  const end = toMinutes(wake)
  return start <= end ? nowMin >= start && nowMin < end : nowMin >= start || nowMin < end
}

export function computeTamagotchi(data: HealthPayload): Tamagotchi {
  const { today } = data
  const history = data.days.filter((d) => d.date !== today.date)

  const sleep = clamp(((today.sleep_hours - 3) / (8 - 3)) * 100)
  const activity = clamp((today.steps / today.step_goal) * 100)

  const restingBaseline = mean(history.map((d) => d.resting_hr)) || today.resting_hr
  const heart = clamp(100 - Math.max(0, today.resting_hr - restingBaseline) * 8)

  const stress = clamp(((75 - today.stress_avg) / 50) * 100)

  const hrvBaseline = mean(history.map((d) => d.hrv)) || today.hrv
  const other = clamp((today.hrv / hrvBaseline) * 100)

  const score = Math.round(
    sleep * WEIGHTS.sleep +
      activity * WEIGHTS.activity +
      heart * WEIGHTS.heart +
      stress * WEIGHTS.stress +
      other * WEIGHTS.other,
  )

  const nowMatch = today.data_until?.match(/T(\d{2}:\d{2})/)
  const asleep = nowMatch ? inSleepWindow(toMinutes(nowMatch[1]), today.bedtime, today.wake_time) : false

  let state: PetState
  if (asleep) state = 'asleep'
  else if (score >= 85) state = 'happy'
  else if (score >= 70) state = 'okay'
  else if (score >= 50) state = 'tired'
  else state = 'sick'

  return {
    score,
    state,
    sub_scores: {
      sleep: Math.round(sleep),
      activity: Math.round(activity),
      heart: Math.round(heart),
      stress: Math.round(stress),
    },
  }
}
