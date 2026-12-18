import { useRef, useState } from 'react'
import { dealResult, dealStatus, type Deal, type DealStatus } from '../deals'
import { dayLabel, num } from '../format'
import type { HealthPayload } from '../types'
import { Card } from './Card'
import { HoverPlay, LiveFill } from './HoverPlay'

const COLLAPSED_COUNT = 3

const STATUS: Record<DealStatus, { label: string; reward: string }> = {
  open: { label: 'Open', reward: 'You get' },
  kept: { label: 'Kept', reward: 'You earned' },
  missed: { label: 'Missed', reward: 'Not earned' },
}

function describe({ metric, target }: Deal): string {
  if (metric === 'steps') return `Walk ${num(Number(target))} steps`
  if (metric === 'sleep_hours') return `Sleep ${target} hours`
  if (metric === 'bedtime') return `In bed by ${target}`
  return `Work out for ${target} min`
}

/** A night belongs to the day it ends on, so a deal for tomorrow's row is about tonight. */
function when({ metric, day }: Deal, today: string): string {
  const isNight = metric === 'sleep_hours' || metric === 'bedtime'
  const daysAway = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000)
  if (daysAway === 0) return isNight ? 'last night' : 'today'
  if (daysAway === 1) return isNight ? 'tonight' : 'tomorrow'
  if (daysAway === -1 && !isNight) return 'yesterday'
  return isNight ? `night before ${dayLabel(day)}` : dayLabel(day)
}

interface DealsCardProps {
  deals: Deal[]
  /** Everything the watch shared, not only the range on screen. */
  data: HealthPayload
  /** The deal that was struck a moment ago. */
  sealedId: string | null
  onRemove: (id: string) => void
}

export function DealsCard({ deals, data, sealedId, onRemove }: DealsCardProps) {
  const [showAll, setShowAll] = useState(false)
  const list = useRef<HTMLUListElement>(null)

  const sorted = deals
    .map((deal) => ({ deal, status: dealStatus(deal, data) }))
    .reverse()
    .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'))
  const shown = showAll ? sorted : sorted.slice(0, COLLAPSED_COUNT)

  return (
    <Card id="deals" title="Your deals" subtitle="with Lumpi">
      <ul className="deals" ref={list} tabIndex={-1} aria-labelledby="deals-title">
        {shown.map(({ deal, status }) => (
          <DealRow
            key={deal.id}
            deal={deal}
            status={status}
            data={data}
            sealed={deal.id === sealedId}
            onRemove={() => {
              list.current?.focus()
              onRemove(deal.id)
            }}
          />
        ))}
      </ul>
      {sorted.length > COLLAPSED_COUNT && (
        <button className="btn btn--ghost btn--small" type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      )}
    </Card>
  )
}

interface DealRowProps {
  deal: Deal
  status: DealStatus
  data: HealthPayload
  sealed: boolean
  onRemove: () => void
}

function DealRow({ deal, status, data, sealed, onRemove }: DealRowProps) {
  const title = describe(deal)
  const result = dealResult(deal, data)
  const isRunning = status === 'open' && deal.day === data.today.date
  const progress = isRunning && typeof result === 'number' ? { value: result, target: Number(deal.target) } : null
  return (
    <li className={`deal ${sealed ? 'deal--sealed' : ''}`}>
      <div className="deal__head">
        <p className="deal__title">
          {title} <span className="deal__when">{when(deal, data.today.date)}</span>
        </p>
        <span className={`deal__stamp deal__stamp--${status}`}>{STATUS[status].label}</span>
      </div>
      {progress && (
        <HoverPlay>
          <div
            className="progress"
            role="progressbar"
            aria-label={`Progress: ${title}`}
            aria-valuemin={0}
            aria-valuemax={progress.target}
            aria-valuenow={Math.min(progress.value, progress.target)}
          >
            <LiveFill
              className="progress__fill deal__fill"
              value={Math.min(100, (progress.value / progress.target) * 100)}
            />
          </div>
          <p className="hint">
            {num(progress.value)} of {num(progress.target)} {deal.metric === 'steps' ? 'steps' : 'min'} so far
          </p>
        </HoverPlay>
      )}
      <div className="deal__foot">
        <p className="deal__reward">
          <span className="muted">{STATUS[status].reward}:</span> {deal.reward}
        </p>
        <button className="deal__remove" type="button" onClick={onRemove} aria-label={`Remove deal: ${title}`}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M3.5 3.5 L12.5 12.5 M12.5 3.5 L3.5 12.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </li>
  )
}
