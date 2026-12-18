export interface HealthDay {
  date: string
  source?: string
  sleep_hours: number
  bedtime: string
  wake_time: string
  steps: number
  step_goal: number
  resting_hr: number
  max_hr: number
  stress_avg: number
  body_battery: number
  body_battery_high: number
  body_battery_low: number
  hrv: number
  past_midnight?: boolean
}

export interface HealthToday extends HealthDay {
  minutes_since_moved?: number
  data_until?: string
}

export interface Workout {
  name: string
  type: string
  start: string
  minutes: number
  distance_km: number
  calories: number
  avg_hr: number
  max_hr: number
}

/** [second, bpm] */
export type HrSample = [number, number]

export interface HealthPayload {
  source?: string
  generated_at?: string
  today: HealthToday
  days: HealthDay[]
  workouts: Workout[]
  /** Missing when the watch recorded no strength sets. */
  squat_hr?: HrSample[]
}

export type PetState = 'happy' | 'okay' | 'tired' | 'sick' | 'asleep'

export interface SubScores {
  sleep: number
  activity: number
  heart: number
  stress: number
}

export interface Tamagotchi {
  score: number
  state: PetState
  sub_scores?: SubScores
}

export type ConnectionStatus = 'idle' | 'fetching' | 'connected'

export interface Connection {
  provider: string
  status: ConnectionStatus
  last_fetched_at: string | null
}

export interface User {
  username: string
  is_demo?: boolean
}
