import type { Call } from '../talk/call'
import { useCallState } from '../talk/useTalk'
import type { HealthPayload, Tamagotchi } from '../types'
import { HoverReplayContext, useHoverReplay } from '../useHoverReplay'
import { EvolvingPet } from './Evolution'
import { HoverPlay, LiveFill, LiveNumber } from './HoverPlay'
import { Pet } from './Pet'
import { bubbleText, isInCall, PET_LOOK } from './petLook'

function scoreColor(score: number) {
  if (score >= 70) return 'var(--lime)'
  if (score >= 50) return 'var(--coral-soft)'
  return 'var(--coral)'
}

function ScoreRing({ score }: { score: number }) {
  const r = 42
  const circumference = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(100, score))
  const { progress, playing, bind } = useHoverReplay()
  const shown = clamped * progress
  return (
    <HoverReplayContext.Provider value={progress}>
      <div
        className={`score-ring${playing ? ' score-ring--playing' : ''}`}
        role="img"
        aria-label={`Health score ${clamped} out of 100`}
        {...bind}
      >
        <svg viewBox="0 0 100 100" width="112" height="112">
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border)" strokeWidth="8" />
          <circle
            className="score-ring__value"
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={scoreColor(clamped)}
            strokeWidth="8"
            strokeLinecap={shown < 1 ? 'butt' : 'round'}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - shown / 100)}
            transform="rotate(-90 50 50)"
          />
        </svg>
        <div className="score-ring__label">
          <LiveNumber className="score-ring__number" value={clamped} />
          <span className="score-ring__max">/ 100</span>
        </div>
      </div>
    </HoverReplayContext.Provider>
  )
}

const SUB_LABELS = [
  ['sleep', 'Sleep'],
  ['activity', 'Activity'],
  ['heart', 'Heart'],
  ['stress', 'Stress'],
] as const

function Subscores({ scores }: { scores: NonNullable<Tamagotchi['sub_scores']> }) {
  return (
    <HoverPlay>
      <ul className="subscores">
        {SUB_LABELS.map(([key, label]) => {
          const value = Math.round(scores[key])
          return (
            <li key={key}>
              <span className="subscores__label">{label}</span>
              <span className="subscores__track">
                <LiveFill className="subscores__fill" value={value} style={{ background: scoreColor(value) }} />
              </span>
              <LiveNumber className="subscores__value" value={value} />
            </li>
          )
        })}
      </ul>
    </HoverPlay>
  )
}

interface PetCardProps {
  data: HealthPayload
  pet: Tamagotchi
  call: Call
  /** The deal that was just struck. The pet hops for each new one. */
  sealedId: string | null
}

export function PetCard({ data, pet, call, sealedId }: PetCardProps) {
  const look = PET_LOOK[pet.state]
  const callState = useCallState(call)
  const inCall = isInCall(callState)
  const line = inCall ? bubbleText(callState) : look.line
  return (
    <div className="pet-card">
      <div className="pet-card__stage">
        <div className={`speech-slot ${inCall ? 'speech-slot--call' : ''}`}>
          {/* Not announced during a call: it changes with every word, and Lumpi says it out loud. */}
          <div className="speech" aria-live={inCall ? 'off' : 'polite'}>
            {line ?? <ThinkingDots />}
          </div>
        </div>
        <EvolvingPet
          data={data}
          pet={pet}
          activity={callState.phase === 'live' ? callState.agent : undefined}
          level={call.level}
          hopKey={sealedId}
        />
      </div>

      <div className="pet-card__stats">
        <div className="pet-card__score">
          <ScoreRing score={pet.score} />
          <div>
            <div className="eyebrow">Health score</div>
            <div className="pet-card__state" style={{ color: look.color }}>
              {look.label}
            </div>
          </div>
        </div>

        {pet.sub_scores && <Subscores scores={pet.sub_scores} />}
      </div>
    </div>
  )
}

function ThinkingDots() {
  return (
    <span className="dots" role="img" aria-label="Thinking">
      <span />
      <span />
      <span />
    </span>
  )
}

export function DormantPetCard() {
  return (
    <div className="pet-card pet-card--dormant">
      <div className="pet-card__stage">
        <Pet state={null} />
      </div>
      <div className="pet-card__stats">
        <h3 className="pet-card__dormant-title">Waiting to wake up</h3>
        <p className="muted">
          Your pet reflects how you're actually doing. Connect your watch and it wakes up with today's health
          score.
        </p>
      </div>
    </div>
  )
}
