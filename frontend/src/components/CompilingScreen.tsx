import { useEffect, useState } from 'react'

const STEPS = ['Connecting to Garmin', 'Reading 7 days', 'Scoring your health']

/** Ticks the first steps on a timer; the last one only ticks once the request has finished. */
export function CompilingScreen({ done }: { done: boolean }) {
  const [ticked, setTicked] = useState(0)

  useEffect(() => {
    const timers = [setTimeout(() => setTicked((t) => Math.max(t, 1)), 1100), setTimeout(() => setTicked((t) => Math.max(t, 2)), 2300)]
    return () => timers.forEach(clearTimeout)
  }, [])

  const completed = done ? STEPS.length : Math.min(ticked, STEPS.length - 1)

  return (
    <section className="compiling" aria-live="polite" aria-busy={!done}>
      <div className="spinner" aria-hidden="true" />
      <h2>Compiling your health data…</h2>
      <ol className="steps">
        {STEPS.map((step, i) => {
          const status = i < completed ? 'done' : i === completed ? 'active' : 'pending'
          return (
            <li key={step} className={`steps__item steps__item--${status}`}>
              <span className="steps__icon" aria-hidden="true">
                {status === 'done' ? (
                  <svg viewBox="0 0 20 20" width="14" height="14">
                    <path d="M4 10.5 L8.2 14.5 L16 6" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : null}
              </span>
              <span>{step}</span>
              <span className="visually-hidden">{status === 'done' ? ' (done)' : status === 'active' ? ' (in progress)' : ''}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
