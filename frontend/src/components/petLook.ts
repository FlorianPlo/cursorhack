import type { PetState } from '../types'

export const PET_LOOK: Record<PetState, { color: string; line: string; label: string }> = {
  happy: { color: '#C8F25A', line: 'Feeling great today!', label: 'Happy' },
  okay: { color: '#9BD88A', line: 'Not bad. A walk would be nice.', label: 'Okay' },
  tired: { color: '#A9B98A', line: 'Yawn… I need more sleep.', label: 'Tired' },
  sick: { color: '#8FA39A', line: "I don't feel well. Rest and water, please.", label: 'Sick' },
  asleep: { color: '#A7A3D9', line: 'Zzz…', label: 'Asleep' },
}
