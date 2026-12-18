import type { HealthPayload, Tamagotchi } from '../types'
import { EvolvingPet } from './Evolution'
import { Pet } from './Pet'
import { PET_LOOK } from './petLook'

function scoreColor(score: number) {
  if (score >= 70) return 'var(--lime)'
  if (score >= 50) return 'var(--coral-soft)'
  return 'var(--coral)'
}

function ScoreRing({ score }: { score: number }) {
  const r = 42
  const circumference = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(100, score))
  return (
    <div className="score-ring" role="img" aria-label={`Health score ${clamped} out of 100`}>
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
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div className="score-ring__label">
        <span className="score-ring__number">{clamped}</span>
        <span className="score-ring__max">/ 100</span>
      </div>
    </div>
  )
}

const SUB_LABELS = [
  ['sleep', 'Sleep'],
  ['activity', 'Activity'],
  ['heart', 'Heart'],
  ['stress', 'Stress'],
] as const

export function PetCard({ data, pet }: { data: HealthPayload; pet: Tamagotchi }) {
  const look = PET_LOOK[pet.state]
  return (
    <div className="pet-card">
      <div className="pet-card__stage">
        <div className="speech" aria-live="polite">
          {look.line}
        </div>
        <EvolvingPet data={data} pet={pet} />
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

        {pet.sub_scores && (
          <ul className="subscores">
            {SUB_LABELS.map(([key, label]) => {
              const value = Math.round(pet.sub_scores![key])
              return (
                <li key={key}>
                  <span className="subscores__label">{label}</span>
                  <span className="subscores__track">
                    <span
                      className="subscores__fill"
                      style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: scoreColor(value) }}
                    />
                  </span>
                  <span className="subscores__value">{value}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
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
