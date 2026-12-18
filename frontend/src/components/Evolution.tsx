import { useEffect, useMemo, useRef, useState } from 'react'
import { drawLumpi, evolve, grow, STAGES, type GrowthDay, type LumpiLook } from '../lumpi.js'
import { computeTamagotchi } from '../score'
import type { HealthPayload, Tamagotchi } from '../types'

const DAY_MS = 2200

const weekday = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('en', { weekday: 'long' })

/**
 * One entry per day, today last. The form comes from the points of all days so far,
 * the mood from that day's health score.
 */
function growthLog(data: HealthPayload, pet: Tamagotchi): GrowthDay[] {
  const days = grow(data.days, (day) => computeTamagotchi({ ...data, today: day }).score)
  // Today has the same mood as the score next to the pet, which also knows when you are asleep.
  return days.map((d, i) => (i === days.length - 1 ? { ...d, mood: pet.state } : d))
}

/** Today's Lumpi in its current form. Clicking it opens the evolution pop-up. */
export function EvolvingPet({ data, pet }: { data: HealthPayload; pet: Tamagotchi }) {
  const log = useMemo(() => growthLog(data, pet), [data, pet])
  const today = log.at(-1)
  const svg = useMemo(() => drawLumpi(today ?? { mood: pet.state }), [today, pet.state])
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        className="pet-button"
        type="button"
        aria-haspopup="dialog"
        aria-label={`Your pet ${STAGES[today?.stage ?? 0].name} looks ${pet.state}. See its evolution`}
        onClick={() => setOpen(true)}
      >
        <span className="pet-button__pet" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
        <span className="pet-button__hint">See evolution</span>
      </button>
      {open && today && <EvolutionDialog log={log} onClose={() => setOpen(false)} />}
    </>
  )
}

function EvolutionDialog({ log, onClose }: { log: GrowthDay[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    if (!el.open) el.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="evolution-dialog"
      aria-labelledby="evolution-title"
      // Always close the dialog itself first: that puts the focus back on the pet.
      onClose={onClose}
      // The padding is on the inner box, so a click on the dialog itself is a click outside.
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <div className="evolution-dialog__box">
        <header className="card__head">
          <h2 className="card__title" id="evolution-title">
            Evolution
          </h2>
          <button className="btn btn--ghost btn--small" type="button" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </header>
        <Evolution log={log} />
      </div>
    </dialog>
  )
}

function Evolution({ log }: { log: GrowthDay[] }) {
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
    void evolve(stageRef.current!, drawn.current, shown)
    drawn.current = shown
  }, [shown])

  const next = STAGES[shown.stage + 1]
  const reached = log[last].stage

  return (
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
  )
}

function Form({ stage, locked }: { stage: number; locked: boolean }) {
  const svg = useMemo(() => drawLumpi({ stage, flat: locked, still: true }), [stage, locked])
  return <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
}
