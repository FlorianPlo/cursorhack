import { describe, expect, it } from 'vitest'
import { easeOutCubic } from './useHoverReplay'

describe('easeOutCubic', () => {
  it('starts at 0 and lands on 1', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
  })

  it('moves quickly at first so the count-up feels snappy', () => {
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5)
  })
})
