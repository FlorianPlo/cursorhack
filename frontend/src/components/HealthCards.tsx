import { dayLabel, duration, mean, num, workoutDate, workoutType } from '../format'
import { theme } from '../theme'
import type { HealthDay, HealthPayload, HealthToday } from '../types'
import { Card } from './Card'
import { HeartRateTrace, MetricChart } from './MetricChart'

const SLEEP_TARGET_HOURS = 7
const MOVE_ALERT_MINUTES = 60

const rangeLabel = (days: HealthDay[]) => (days.length === 1 ? 'Today' : `Last ${days.length} days`)

/** Average of the days before today, used as the personal baseline. */
function baseline(data: HealthPayload, pick: (d: HealthDay) => number): number | null {
  const prior = data.days.filter((d) => d.date !== data.today.date).map(pick)
  return prior.length ? mean(prior) : null
}

function Delta({ value, base, unit, higherIsBetter }: { value: number; base: number | null; unit: string; higherIsBetter: boolean }) {
  if (base == null) return null
  const diff = Math.round(value - base)
  if (diff === 0) return <span className="delta">Same as your average</span>
  const good = higherIsBetter ? diff > 0 : diff < 0
  return (
    <span className={`delta ${good ? 'good' : 'bad'}`}>
      {diff > 0 ? '+' : '−'}
      {Math.abs(diff)} {unit} vs your average
    </span>
  )
}

function Stat({ value, unit, tone }: { value: string; unit?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="stat__value">{value}</span>
      {unit && <span className="stat__unit">{unit}</span>}
    </div>
  )
}

export function SleepCard({ data }: { data: HealthPayload }) {
  const { today, days } = data
  const short = today.sleep_hours < SLEEP_TARGET_HOURS
  return (
    <Card id="sleep" title="Sleep" subtitle={rangeLabel(days)}>
      <div className="card__summary">
        <Stat value={num(today.sleep_hours, 1)} unit="h last night" tone={short ? 'bad' : 'good'} />
        <p className="muted">
          {today.bedtime} <span aria-label="to">→</span> {today.wake_time}
        </p>
      </div>
      <MetricChart
        kind="bar"
        label="Sleep"
        unit="h"
        digits={1}
        labels={days.map((d) => dayLabel(d.date))}
        values={days.map((d) => d.sleep_hours)}
        colors={days.map((d) => (d.sleep_hours < SLEEP_TARGET_HOURS ? theme.coralSoft : theme.lime))}
        refLine={{ value: SLEEP_TARGET_HOURS, label: `${SLEEP_TARGET_HOURS} h` }}
        ariaLabel={`Sleep per night, ${rangeLabel(days).toLowerCase()}`}
      />
    </Card>
  )
}

function MovementAlert({ today }: { today: HealthToday }) {
  if (today.minutes_since_moved == null || today.minutes_since_moved <= MOVE_ALERT_MINUTES) return null
  return <p className="alert bad">No movement for {duration(today.minutes_since_moved)}</p>
}

export function StepsCard({ data }: { data: HealthPayload }) {
  const { today, days } = data
  const pct = Math.min(100, (today.steps / today.step_goal) * 100)
  const reached = today.steps >= today.step_goal
  return (
    <Card id="steps" title="Steps" subtitle={rangeLabel(days)}>
      <div className="card__summary">
        <div className="stat">
          <span className="stat__value">{num(today.steps)}</span>
          <span className="stat__unit">/ {num(today.step_goal)} goal</span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Step goal progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          <span className="progress__fill" style={{ width: `${pct}%`, background: reached ? theme.lime : theme.coral }} />
        </div>
        <MovementAlert today={today} />
      </div>
      <MetricChart
        kind="bar"
        label="Steps"
        labels={days.map((d) => dayLabel(d.date))}
        values={days.map((d) => d.steps)}
        colors={days.map((d) => (d.steps >= d.step_goal ? theme.lime : theme.coralSoft))}
        ariaLabel={`Daily steps, ${rangeLabel(days).toLowerCase()}`}
      />
    </Card>
  )
}

export function HeartCard({ data }: { data: HealthPayload }) {
  const { today, days } = data
  return (
    <Card id="heart" title="Heart rate" subtitle={rangeLabel(days)}>
      <div className="card__summary">
        <Stat value={num(today.resting_hr)} unit="bpm resting" />
        <p className="muted">
          Max today <strong className="text">{num(today.max_hr)} bpm</strong>
        </p>
        <Delta value={today.resting_hr} base={baseline(data, (d) => d.resting_hr)} unit="bpm" higherIsBetter={false} />
      </div>
      <MetricChart
        kind="line"
        label="Resting HR"
        unit="bpm"
        labels={days.map((d) => dayLabel(d.date))}
        values={days.map((d) => d.resting_hr)}
        ariaLabel={`Resting heart rate, ${rangeLabel(days).toLowerCase()}`}
      />
    </Card>
  )
}

export function HrvCard({ data }: { data: HealthPayload }) {
  const { today, days } = data
  return (
    <Card id="hrv" title="HRV" subtitle={rangeLabel(days)}>
      <div className="card__summary">
        <Stat value={num(today.hrv)} unit="ms" />
        <p className="muted">Heart rate variability overnight. Higher usually means better recovered.</p>
        <Delta value={today.hrv} base={baseline(data, (d) => d.hrv)} unit="ms" higherIsBetter />
      </div>
      <MetricChart
        kind="line"
        label="HRV"
        unit="ms"
        labels={days.map((d) => dayLabel(d.date))}
        values={days.map((d) => d.hrv)}
        ariaLabel={`Heart rate variability, ${rangeLabel(days).toLowerCase()}`}
      />
    </Card>
  )
}

function stressLevel(v: number) {
  if (v <= 25) return 'Resting'
  if (v <= 50) return 'Low'
  if (v <= 75) return 'Medium'
  return 'High'
}

export function StressCard({ data }: { data: HealthPayload }) {
  const { today, days } = data
  return (
    <Card id="stress" title="Stress" subtitle={rangeLabel(days)}>
      <div className="card__summary">
        <Stat value={num(today.stress_avg)} unit={`avg · ${stressLevel(today.stress_avg)}`} tone={today.stress_avg > 50 ? 'bad' : undefined} />
        <p className="muted">Garmin stress score, 0 to 100.</p>
        <Delta value={today.stress_avg} base={baseline(data, (d) => d.stress_avg)} unit="pts" higherIsBetter={false} />
      </div>
      <MetricChart
        kind="line"
        label="Stress"
        labels={days.map((d) => dayLabel(d.date))}
        values={days.map((d) => d.stress_avg)}
        ariaLabel={`Average stress, ${rangeLabel(days).toLowerCase()}`}
      />
    </Card>
  )
}

function Battery({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value))
  const color = v < 25 ? theme.coral : v < 50 ? theme.coralSoft : theme.lime
  return (
    <div className="battery" role="meter" aria-label="Body battery" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <div className="battery__body">
        <div className="battery__fill" style={{ width: `${v}%`, background: color }} />
        <span className="battery__text">{v}</span>
      </div>
      <div className="battery__cap" />
    </div>
  )
}

export function BodyBatteryCard({ data }: { data: HealthPayload }) {
  const { today, days } = data
  return (
    <Card id="body-battery" title="Body battery" subtitle={rangeLabel(days)}>
      <div className="card__summary">
        <Battery value={today.body_battery} />
        <p className="muted">
          High <strong className="text">{today.body_battery_high}</strong> · Low{' '}
          <strong className="text">{today.body_battery_low}</strong>
        </p>
      </div>
      <MetricChart
        kind="line"
        label="Body battery"
        labels={days.map((d) => dayLabel(d.date))}
        values={days.map((d) => d.body_battery)}
        beginAtZero
        ariaLabel={`Body battery, ${rangeLabel(days).toLowerCase()}`}
      />
    </Card>
  )
}

export function WorkoutsCard({ data }: { data: HealthPayload }) {
  const { workouts } = data
  return (
    <Card
      id="workouts"
      title="Workouts"
      subtitle={workouts.length ? `${workouts.length} logged` : undefined}
      className="card--wide"
    >
      {workouts.length === 0 ? (
        <p className="empty">No workouts in this range yet.</p>
      ) : (
        <ul className="workouts">
          {workouts.map((w) => (
            <li key={`${w.start}-${w.name}`} className="workout">
              <div className="workout__head">
                <span className="workout__name">{w.name}</span>
                <span className="chip">{workoutType(w.type)}</span>
              </div>
              <div className="workout__date muted">{workoutDate(w.start)}</div>
              <dl className="workout__stats">
                <div>
                  <dt>Time</dt>
                  <dd>{w.minutes} min</dd>
                </div>
                <div>
                  <dt>Distance</dt>
                  <dd>{num(w.distance_km, 1)} km</dd>
                </div>
                <div>
                  <dt>Calories</dt>
                  <dd>{num(w.calories)} kcal</dd>
                </div>
                <div>
                  <dt>Avg / max HR</dt>
                  <dd>
                    {w.avg_hr} / {w.max_hr} bpm
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function SquatCard({ data }: { data: HealthPayload }) {
  const samples = data.squat_hr
  if (!samples.length) {
    return (
      <Card id="squat" title="Last squat set">
        <p className="empty">No strength sets recorded yet.</p>
      </Card>
    )
  }
  const bpm = samples.map(([, b]) => b)
  const seconds = samples[samples.length - 1][0] - samples[0][0]
  return (
    <Card id="squat" title="Last squat set" subtitle={`${seconds} s`}>
      <div className="card__summary">
        <Stat value={num(Math.max(...bpm))} unit="bpm peak" />
        <p className="muted">
          Started at <strong className="text">{bpm[0]} bpm</strong>, ended at{' '}
          <strong className="text">{bpm[bpm.length - 1]} bpm</strong>
        </p>
      </div>
      <HeartRateTrace samples={samples} ariaLabel="Heart rate during the last squat set" />
    </Card>
  )
}

export function TalkCard() {
  return (
    <Card id="talk" title="Talk to your pet" className="card--talk">
      <p className="muted">Ask why you feel tired, or strike a deal: sleep in tomorrow if you hit your steps today.</p>
      <button className="btn btn--mic" type="button" disabled aria-describedby="talk-soon">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
        Hold to talk
      </button>
      <p className="hint" id="talk-soon">
        Coming soon: voice coach powered by Mazed
      </p>
    </Card>
  )
}
