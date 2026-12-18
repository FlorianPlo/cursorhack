import type { HealthDay, PetState } from './types'

export interface LumpiLook {
  stage: number
  mood: PetState
  /** 0 to 1, progress towards the next form. */
  growth: number
}

export interface GrowthDay extends LumpiLook {
  date: string
  score: number
  gained: number
  /** Everything collected up to and including this day. */
  points: number
}

export const STAGES: { name: string; from: number }[]
export function grow(days: HealthDay[], scoreOf?: (day: HealthDay) => number): GrowthDay[]
export function drawLumpi(look: Partial<LumpiLook> & { flat?: boolean; still?: boolean; label?: string; face?: PetState }): string
export function evolve(el: HTMLElement, from: LumpiLook | null, to: LumpiLook): Promise<boolean>
