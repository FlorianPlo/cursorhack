import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { connectGarmin, getConnections, getHealth, getTamagotchi, isUnauthorized, logout, me } from '../api'
import { Card } from '../components/Card'
import { CompilingScreen } from '../components/CompilingScreen'
import { ConnectCard } from '../components/ConnectCard'
import { Header } from '../components/Header'
import {
  BodyBatteryCard,
  HeartCard,
  HrvCard,
  SleepCard,
  SquatCard,
  StepsCard,
  StressCard,
  TalkCard,
  WorkoutsCard,
} from '../components/HealthCards'
import { DormantPetCard, PetCard } from '../components/PetCard'
import type { Connection, HealthPayload, Range, Tamagotchi } from '../types'

const METRIC_SECTIONS = [
  { id: 'sleep', label: 'Sleep' },
  { id: 'steps', label: 'Steps' },
  { id: 'heart', label: 'Heart rate' },
  { id: 'hrv', label: 'HRV' },
  { id: 'stress', label: 'Stress' },
  { id: 'body-battery', label: 'Body battery' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'squat', label: 'Last squat set' },
]

type Phase = 'loading' | 'error' | 'ready'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function Dashboard() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState<Phase>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [connection, setConnection] = useState<Connection | null>(null)
  const [range, setRange] = useState<Range>('7d')
  const [health, setHealth] = useState<HealthPayload | null>(null)
  const [pet, setPet] = useState<Tamagotchi | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [compiling, setCompiling] = useState(false)
  const [compileDone, setCompileDone] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)
  const [lastKey, setLastKey] = useState('')
  const rangeRequest = useRef(0)

  const handleError = useCallback(
    (err: unknown) => {
      if (isUnauthorized(err)) {
        navigate('/login', { replace: true })
        return true
      }
      return false
    },
    [navigate],
  )

  const loadData = useCallback(async (r: Range) => {
    const [h, p] = await Promise.all([getHealth(r), getTamagotchi()])
    setHealth(h)
    setPet(p)
  }, [])

  const load = useCallback(async () => {
    try {
      await me()
      let conn = await getConnections()
      if (conn.status === 'fetching') {
        // A fetch started elsewhere (another tab or a reload mid-connect): wait for it to land.
        setCompiling(true)
        while (conn.status === 'fetching') {
          await wait(1500)
          conn = await getConnections()
        }
        setCompiling(false)
      }
      setConnection(conn)
      if (conn.status === 'connected') await loadData('7d')
      setPhase('ready')
    } catch (err) {
      setCompiling(false)
      if (!handleError(err)) {
        setLoadError((err as Error).message)
        setPhase('error')
      }
    }
  }, [handleError, loadData])

  useEffect(() => {
    // Every setState in load() runs after an await, so nothing cascades synchronously.
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  async function connect(apiKey: string) {
    setConnectError(null)
    setLastKey(apiKey)
    setCompileDone(false)
    setCompiling(true)
    try {
      const conn = await connectGarmin(apiKey)
      if (conn.status !== 'connected') throw new Error('Your watch did not finish syncing. Try again in a moment.')
      await loadData(range)
      setConnection(conn)
      setCompileDone(true)
      await wait(700)
    } catch (err) {
      if (handleError(err)) return
      setConnectError((err as Error).message)
    } finally {
      setCompiling(false)
    }
  }

  async function changeRange(r: Range) {
    if (r === range) return
    setRange(r)
    const id = ++rangeRequest.current
    setRefreshing(true)
    try {
      const h = await getHealth(r)
      if (id === rangeRequest.current) setHealth(h)
    } catch (err) {
      handleError(err)
    } finally {
      if (id === rangeRequest.current) setRefreshing(false)
    }
  }

  async function doLogout() {
    try {
      await logout()
    } catch {
      /* the session is gone either way */
    }
    navigate('/login', { replace: true })
  }

  const connected = connection?.status === 'connected' && health && pet
  const sections = [
    { id: 'pet', label: 'Your pet' },
    ...(connected ? METRIC_SECTIONS : [{ id: 'connect', label: 'Connect your watch' }]),
    { id: 'talk', label: 'Talk to your pet' },
  ]
  const fewerDaysThanAsked = connected && range === '30d' && health.days.length < 30

  return (
    <div className="app" id="top">
      <Header
        connection={connection}
        range={range}
        onRangeChange={changeRange}
        showRange={Boolean(connected) && !compiling}
        sections={sections}
        onLogout={doLogout}
      />

      <main className="main">
        {compiling ? (
          <CompilingScreen done={compileDone} />
        ) : phase === 'loading' ? (
          <SkeletonGrid />
        ) : phase === 'error' ? (
          <div className="state-panel" role="alert">
            <h2>We couldn't load your dashboard</h2>
            <p className="muted">{loadError}</p>
            <button
              className="btn btn--primary"
              type="button"
              onClick={() => {
                setPhase('loading')
                load()
              }}
            >
              Try again
            </button>
          </div>
        ) : connected ? (
          <>
            {fewerDaysThanAsked && (
              <p className="notice">
                Your watch has shared {health.days.length} days so far, so 30d shows everything available.
              </p>
            )}
            <div className={`grid ${refreshing ? 'grid--refreshing' : ''}`} aria-busy={refreshing}>
              <Card id="pet" title="Your pet" className="card--pet">
                <PetCard pet={pet} />
              </Card>
              <SleepCard data={health} />
              <StepsCard data={health} />
              <HeartCard data={health} />
              <HrvCard data={health} />
              <StressCard data={health} />
              <BodyBatteryCard data={health} />
              <WorkoutsCard data={health} />
              <SquatCard data={health} />
              <TalkCard />
            </div>
          </>
        ) : (
          <div className="grid">
            <Card id="pet" title="Your pet" className="card--pet">
              <DormantPetCard />
            </Card>
            <Card id="connect" title="Connect your watch" className="card--connect">
              <ConnectCard onConnect={connect} error={connectError} initialKey={lastKey} />
            </Card>
            {METRIC_SECTIONS.slice(0, 6).map((s) => (
              <LockedCard key={s.id} title={s.label} />
            ))}
            <TalkCard />
          </div>
        )}
      </main>
    </div>
  )
}

function LockedCard({ title }: { title: string }) {
  return (
    <Card title={title} className="card--locked">
      <div className="locked-bars" aria-hidden="true">
        {[40, 65, 50, 80, 35, 70, 55].map((h, i) => (
          <span key={i} style={{ height: `${h}%` }} />
        ))}
      </div>
      <p className="muted">Appears once your watch is connected.</p>
    </Card>
  )
}

function SkeletonGrid() {
  return (
    <div className="grid" aria-busy="true" aria-label="Loading your dashboard">
      <div className="card card--pet skeleton" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="card skeleton" />
      ))}
    </div>
  )
}
