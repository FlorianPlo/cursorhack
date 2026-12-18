import { createContext, useCallback, useContext, useEffect, useRef, useState, type PointerEvent } from 'react'

/** Quick enough to feel like a toy, short enough that the real number is back almost at once. */
export const HOVER_REPLAY_MS = 420

export const HoverReplayContext = createContext<number | null>(null)

export function useHoverProgress() {
  return useContext(HoverReplayContext) ?? 1
}

export function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3
}

const canHoverReplay = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Resting progress is 1, so the dashboard always shows the real value.
 * A mouse hover replays 0 → 1; leaving snaps back to 1 even mid-count.
 */
export function useHoverReplay() {
  const [progress, setProgress] = useState(1)
  const frame = useRef(0)

  const settle = useCallback(() => {
    cancelAnimationFrame(frame.current)
    setProgress(1)
  }, [])

  const play = useCallback(() => {
    if (!canHoverReplay()) return
    cancelAnimationFrame(frame.current)
    const started = performance.now()
    setProgress(0)
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / HOVER_REPLAY_MS)
      setProgress(easeOutCubic(t))
      if (t < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }, [])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  return {
    progress,
    playing: progress < 1,
    bind: {
      onPointerEnter: (e: PointerEvent) => {
        if (e.pointerType === 'mouse') play()
      },
      onPointerLeave: settle,
    },
  }
}
