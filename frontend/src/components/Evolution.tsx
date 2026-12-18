import { useEffect, useMemo, useRef, useState } from 'react'
import { drawLumpi, evolve, grow, STAGES, type GrowthDay, type LumpiLook } from '../lumpi.js'
import { computeTamagotchi } from '../score'
import type { AgentState } from '../talk/call'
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

const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface EvolvingPetProps {
  data: HealthPayload
  pet: Tamagotchi
  /** Set during a call. Added on top of the mood, which stays the base look. */
  activity?: AgentState
  /** How loud the pet is right now, 0 to 1, or null when unknown. */
  level?: () => number | null
  /** The pet hops whenever this changes to something new. */
  hopKey?: string | null
}

/**
 * Today's Lumpi in its current form. Clicking it opens the evolution pop-up.
 * In a call only a class and the mouth's transform change, so the drawing itself stays in place.
 */
export function EvolvingPet({ data, pet, activity, level, hopKey }: EvolvingPetProps) {
  const log = useMemo(() => growthLog(data, pet), [data, pet])
  const today = log.at(-1)
  // A sleeping pet opens its eyes for a call, but only halfway.
  const face = activity && pet.state === 'asleep' ? 'tired' : pet.state
  const svg = useMemo(() => drawLumpi({ ...(today ?? { mood: pet.state }), face }), [today, pet.state, face])
  const drawing = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  // The mouth opens with how loud Lumpi is. Written straight to the DOM: this runs every frame.
  useEffect(() => {
    // Without motion the mouth stays half open, as the stylesheet has it.
    if (activity !== 'speaking' || isCalm()) return
    const mouth = drawing.current!.querySelector<SVGElement>('.lp-talk')!
    let gap = 0.4
    let frame = requestAnimationFrame(function tick(now) {
      const target = level?.() ?? 0.35 + 0.35 * Math.sin(now / 70) * Math.sin(now / 190)
      gap += (target - gap) * (target > gap ? 0.5 : 0.25)
      mouth.style.transform = `scale(${1.1 - 0.2 * gap}, ${0.14 + 0.86 * gap})`
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [activity, level, svg])

  useEffect(() => {
    if (!hopKey || isCalm()) return
    drawing.current!.querySelector('.lp-all')!.animate(
      [
        { translate: '0 0', scale: '1 1', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        { translate: '0 -26px', scale: '0.97 1.04', offset: 0.4, easing: 'cubic-bezier(0.55, 0, 0.85, 0.4)' },
        { translate: '0 0', scale: '1.06 0.94', offset: 0.75, easing: 'ease-out' },
        { translate: '0 0', scale: '1 1' },
      ],
      { duration: 620, iterations: 2 },
    )
  }, [hopKey])

  return (
    <>
      <button
        className="pet-button"
        type="button"
        aria-haspopup="dialog"
        aria-label={`Your pet ${STAGES[today?.stage ?? 0].name} looks ${pet.state}. See its evolution`}
        onClick={() => setOpen(true)}
      >
        <span
          ref={drawing}
          className={`pet-button__pet ${activity ? `pet-button__pet--${activity}` : ''}`}
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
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
