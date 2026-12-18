import { useCallback, useEffect, useRef, useState } from 'react'
import type { Deal } from '../deals'
import { adoptPerson } from '../person'
import type { Call } from './call'
import { forget, getMemory, NO_MEMORY, phoneMe, settlePlan, withPlan, type Memory, type Plan } from './memory'

const REFRESH_MS = 60_000
/** The server writes the summary a moment after the call is over. */
const SUMMARY_MS = 3_000
const RING_CHECK_MS = 4_000
/** A phone rings for about this long. After that the button is back, whatever happened. */
const RING_MS = 32_000

export type LumpiMemory = ReturnType<typeof useMemory>

/** Keeps what Lumpi remembers up to date while `enabled`. `onDeals` gets the deals the server knows. */
export function useMemory(call: Call, enabled: boolean, onDeals: (deals: Deal[]) => void) {
  /** Null while there is no memory to reach. */
  const [memory, setMemory] = useState<Memory | null>(null)
  /** The time plans are compared with. Moves on with every refresh. */
  const [now, setNow] = useState(Date.now)
  /** The call that is ringing the phone right now. */
  const [ringing, setRinging] = useState<string | null>(null)
  /** Counts changes, so an answer that was on its way before one doesn't undo it. */
  const version = useRef(0)

  const refresh = useCallback(async () => {
    const asked = ++version.current
    const next = await getMemory()
    if (asked !== version.current) return
    setNow(Date.now())
    if (!next) return
    setMemory(next)
    onDeals(next.deals)
    setRinging((id) => (next.calls.some((c) => c.id === id && c.outcome !== 'running') ? null : id))
  }, [onDeals])

  const addPlan = useCallback((plan: Plan) => {
    version.current++
    setNow(Date.now())
    setMemory((m) => withPlan(m ?? NO_MEMORY, plan))
  }, [])

  useEffect(() => {
    if (!enabled) return
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    const onHash = () => adoptPerson() && void refresh()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('hashchange', onHash)

    let summaryTimer: ReturnType<typeof setTimeout> | undefined
    let wasLive = false
    const unsubscribe = call.subscribe(() => {
      const isLive = call.getState().phase === 'live'
      if (wasLive && !isLive) {
        void refresh()
        clearTimeout(summaryTimer)
        summaryTimer = setTimeout(refresh, SUMMARY_MS)
      }
      wasLive = isLive
    })
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('hashchange', onHash)
      clearTimeout(summaryTimer)
      unsubscribe()
    }
  }, [call, enabled, refresh])

  // Without a memory there is nothing to ask for every minute.
  const isReachable = memory !== null
  useEffect(() => {
    if (!enabled || !isReachable) return
    const timer = setInterval(() => document.visibilityState === 'visible' && void refresh(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [enabled, isReachable, refresh])

  useEffect(() => {
    if (!ringing) return
    const check = setInterval(refresh, RING_CHECK_MS)
    const stop = setTimeout(() => setRinging(null), RING_MS)
    return () => {
      clearInterval(check)
      clearTimeout(stop)
    }
  }, [ringing, refresh])

  return {
    memory,
    now,
    isRinging: ringing !== null,
    addPlan,
    /** These three throw a TalkError with a message for the user. */
    settle: async (id: string, status: 'done' | 'missed') => addPlan(await settlePlan(id, status)),
    callPhone: async () => setRinging(await phoneMe()),
    async forget() {
      await forget()
      version.current++
      setMemory((m) => ({ ...NO_MEMORY, can_phone: m?.can_phone ?? false }))
    },
  }
}
