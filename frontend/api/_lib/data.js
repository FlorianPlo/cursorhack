import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeTamagotchi } from './score.js'

const dir = dirname(fileURLToPath(import.meta.url))
const health = JSON.parse(readFileSync(join(dir, 'lumpi_demo.json'), 'utf8'))

export function getHealth(range) {
  const n = range === '30d' ? 30 : 7
  return { ...health, days: health.days.slice(-n) }
}

export function getTamagotchi() {
  return computeTamagotchi(health)
}

export function lastFetchedAt() {
  return health.generated_at ?? new Date().toISOString()
}
