import { useEffect, useMemo, useRef, useState } from 'react'
import { drawLumpi, evolve, grow, STAGES, type LumpiLook } from '../lumpi.js'
import { computeTamagotchi } from '../score'
import type { HealthPayload, Tamagotchi } from '../types'
import { Card } from './Card'

const DAY_MS = 2200

const weekday = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('en', { weekday: 'long' })

/** Lumpi's form comes from the points of all days, its mood from the day shown. */
export function EvolutionCard({ data, pet }: { data: HealthPayload; pet: Tamagotchi }) {
  const log = useMemo(() => {
    const days = grow(data.days, (day) => computeTamagotchi({ ...data, today: day }).score)
    // The last day is today: same mood as the pet card, which also knows when you are asleep.
    return days.map((d, i) => (i === days.length - 1 ? { ...d, mood: pet.state } : d))
  }, [data, pet])

  const last = log.length - 1
  /** Index of the day being replayed, or null when showing today. */
  const [replay, setReplay] = useState<number | null>(null)
  const shown = log[Math.min(replay ?? last, last)]

  useEffect(() => {
    if (replay === null) return
    const timer = setTimeout(() => setReplay(replay < last ? replay + 1 : null), DAY_MS)
    return () => clearTimeout(timer)
  }, [replay, last])

  const stageRef = useRef<HTMLDivElement>(null)
  const drawn = useRef<LumpiLook | null>(null)
  useEffect(() => {
    if (!shown) return
    void evolve(stageRef.current!, drawn.current, shown)
    drawn.current = shown
  }, [shown])

  if (!shown) return null
  const next = STAGES[shown.stage + 1]
  const reached = log[last].stage

  return (
    <Card id="evolution" title="Evolution" className="card--evolution">
      <div className="evolution">
        <div className="evolution__pet" ref={stageRef} />
        <div className="evolution__info">
          <div>
            <div className="evolution__name">{STAGES[shown.stage].name}</div>
            <p className="muted">
              {replay === null ? 'Today' : weekday(shown.date)} added {shown.gained} points.{' '}
              {next ? `${next.from - shown.points} more until ${next.name}.` : 'Fully grown.'}
            </p>
          </div>
          <div className="evolution__track">
            <span style={{ width: `${shown.growth * 100}%` }} />
          </div>
          <ol className="evolution__forms">
            {STAGES.map((form, i) => (
              <li key={form.name} aria-current={i === shown.stage ? 'step' : undefined}>
                <Form stage={i} locked={i > reached} />
                <span>{form.name}</span>
                <span className="hint">{form.from ? `${form.from} points` : 'Start'}</span>
              </li>
            ))}
          </ol>
          <button className="btn btn--ghost btn--small" type="button" onClick={() => setReplay(replay === null ? 0 : null)}>
            {replay === null ? 'Replay the week' : 'Stop'}
          </button>
        </div>
      </div>
    </Card>
  )
}

function Form({ stage, locked }: { stage: number; locked: boolean }) {
  const svg = useMemo(() => drawLumpi({ stage, flat: locked, still: true }), [stage, locked])
  return <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}
