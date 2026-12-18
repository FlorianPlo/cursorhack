import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../components/Header'
import { HoverPlay, LiveFill, LiveNumber } from '../components/HoverPlay'
import { Pet } from '../components/Pet'
import {
  badges,
  challengeProgress,
  challenges,
  formatChallengeCount,
  leaderboard,
  spots,
  type ChallengePeriod,
} from '../mock/social'

export default function Squad() {
  const [period, setPeriod] = useState<ChallengePeriod>('week')
  const [selectedSpot, setSelectedSpot] = useState(spots[0]?.id ?? '')
  const challenge = challenges[period]
  const { pct, clamped } = challengeProgress(challenge)
  const collected = badges.filter((b) => b.collected).length

  return (
    <div className="app" id="top">
      <Header
        connection={null}
        sections={[
          { id: 'dashboard', label: 'Dashboard', to: '/' },
          { id: 'squad', label: 'Squad', to: '/squad' },
        ]}
      />

      <main className="main squad">
        <div className="squad__toolbar">
          <Link className="pill pill--outline" to="/">
            ← Back to dashboard
          </Link>
          <span className="pill pill--muted">Coming next · mock data</span>
        </div>

        <h1 className="squad__title">Squad and spots</h1>

        <section className="card card--wide squad__split">
          <div className="squad__half">
            <header className="card__head">
              <h2 className="card__title">Squad challenge</h2>
            </header>

            <div className="segmented" role="group" aria-label="Challenge period">
              <button type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>
                Weekly
              </button>
              <button type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>
                Monthly
              </button>
            </div>

            <HoverPlay className="squad__panel">
              <p className="muted">{challenge.periodLabel}</p>
              <p className="squad__goal">{challenge.goalLabel}</p>
              <div
                className="progress progress--tall"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={clamped}
                aria-label="Squad challenge progress"
              >
                <LiveFill className="progress__fill" value={clamped} />
              </div>
              <p className="squad__progress-copy">
                {formatChallengeCount(challenge.current, challenge.unit)} of{' '}
                {formatChallengeCount(challenge.goal, challenge.unit)} {challenge.unit} as a squad ({pct}%)
              </p>
              <p className="squad__reward">{challenge.reward}</p>
            </HoverPlay>

            <ol className="leaderboard">
              {leaderboard.map((person, i) => (
                <HoverPlay
                  as="li"
                  key={person.id}
                  className={`leaderboard__row${person.isYou ? ' leaderboard__row--you' : ''}`}
                >
                  <span className="leaderboard__rank">{i + 1}</span>
                  <Pet state="okay" size={36} bodyColor={person.color} still />
                  <span className="leaderboard__name">{person.name}</span>
                  <span className="leaderboard__steps">
                    <LiveNumber value={person.steps} /> steps
                  </span>
                </HoverPlay>
              ))}
            </ol>

            <div className="squad__actions">
              <button className="btn btn--primary" type="button">
                Invite friends
              </button>
              <button className="btn btn--ghost" type="button">
                Share progress
              </button>
            </div>
          </div>

          <div className="squad__half">
            <header className="card__head">
              <h2 className="card__title">Spot hunt</h2>
            </header>
            <p className="muted">
              Walk to a spot, check in, and collect its badge. Meet your squad there and share what you achieved.
            </p>

            <SpotMap selectedId={selectedSpot} onSelect={setSelectedSpot} />

            <ul className="spot-list">
              {spots.map((spot) => (
                <li key={spot.id}>
                  <button
                    type="button"
                    className={`spot-list__row${selectedSpot === spot.id ? ' spot-list__row--active' : ''}`}
                    onClick={() => setSelectedSpot(spot.id)}
                  >
                    <span className="spot-list__pin" style={{ background: spot.pinColor }} aria-hidden="true" />
                    <span className="spot-list__body">
                      <span className="spot-list__name">{spot.name}</span>
                      <span className="muted">{spot.blurb}</span>
                    </span>
                    <span className="spot-list__meta">
                      <span>{spot.distanceLabel}</span>
                      <span className="chip">{spot.badgeName}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="badges-block">
              <p className="badges-block__label">
                Badges collected: {collected} of {badges.length}
              </p>
              <ul className="badges">
                {badges.map((b) => (
                  <li key={b.id}>
                    <span
                      className={`badge-orb${b.collected ? ' badge-orb--got' : ''}`}
                      title={b.name}
                      aria-label={`${b.name}${b.collected ? ' collected' : ' locked'}`}
                    >
                      {b.name.slice(0, 1)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

function SpotMap({ selectedId, onSelect }: { selectedId: string; onSelect: (id: string) => void }) {
  return (
    <svg className="spot-map" viewBox="0 0 400 280" role="img" aria-label="Stylised map of nearby spots">
      <rect width="400" height="280" rx="14" fill="#0E1116" />
      {/* Parks */}
      <ellipse cx="95" cy="70" rx="55" ry="38" fill="#1A3A28" />
      <ellipse cx="320" cy="60" rx="48" ry="32" fill="#1A3A28" />
      <ellipse cx="210" cy="220" rx="70" ry="36" fill="#1A3A28" />
      {/* Streets */}
      <path d="M0 140 H400" stroke="#262C36" strokeWidth="14" />
      <path d="M0 90 H400" stroke="#1C212A" strokeWidth="6" />
      <path d="M0 200 H400" stroke="#1C212A" strokeWidth="6" />
      <path d="M130 0 V280" stroke="#262C36" strokeWidth="12" />
      <path d="M260 0 V280" stroke="#1C212A" strokeWidth="7" />
      <path d="M40 40 L360 250" stroke="#1C212A" strokeWidth="5" />
      {/* River */}
      <path
        d="M0 175 C80 155 140 195 220 175 S340 150 400 170 L400 195 C340 175 280 205 220 195 S80 175 0 195 Z"
        fill="#2A4A6A"
        opacity="0.9"
      />
      {/* You */}
      <circle cx="200" cy="148" r="7" fill="#F2F4F7" stroke="#0E1116" strokeWidth="2" />
      <text x="200" y="168" textAnchor="middle" fill="#A3ACB9" fontSize="11" fontFamily="Inter, sans-serif">
        You
      </text>
      {/* Pins */}
      {spots.map((spot) => {
        const selected = spot.id === selectedId
        return (
          <g
            key={spot.id}
            className="spot-map__pin"
            style={{ cursor: 'pointer' }}
            onClick={() => onSelect(spot.id)}
            role="button"
            tabIndex={0}
            aria-label={spot.name}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(spot.id)
              }
            }}
          >
            {selected && <circle cx={spot.x} cy={spot.y - 4} r="22" fill={spot.pinColor} opacity="0.28" />}
            <path
              d={`M${spot.x} ${spot.y + 10} C${spot.x} ${spot.y + 10} ${spot.x - 12} ${spot.y - 8} ${spot.x - 12} ${spot.y - 18} A12 12 0 1 1 ${spot.x + 12} ${spot.y - 18} C${spot.x + 12} ${spot.y - 8} ${spot.x} ${spot.y + 10} ${spot.x} ${spot.y + 10} Z`}
              fill={spot.pinColor}
            />
            <circle cx={spot.x} cy={spot.y - 18} r="4.5" fill="#0E1116" />
          </g>
        )
      })}
    </svg>
  )
}
