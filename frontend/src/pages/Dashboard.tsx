import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { connectDemo, connectProvider, disconnect, getConnections, getHealth, getTamagotchi } from '../api'
import { Card } from '../components/Card'
import { CompilingScreen } from '../components/CompilingScreen'
import { ConnectCard } from '../components/ConnectCard'
import { DealsCard } from '../components/DealsCard'
import { Header } from '../components/Header'
import {
  BodyBatteryCard,
  HeartCard,
  HrvCard,
  SleepCard,
  SquatCard,
  StepsCard,
  StressCard,
  WorkoutsCard,
} from '../components/HealthCards'
import { MemoryCard } from '../components/MemoryCard'
import { DormantPetCard, PetCard } from '../components/PetCard'
import { CallBar, LockedTalkCard, TalkCard } from '../components/TalkCard'
import { addDeal, loadDeals, loadRemovedIds, mergeDeals, saveDeals, saveRemovedIds, type Deal } from '../deals'
import { squadTeaserCopy } from '../mock/social'
import { bodyLead, planQuestion } from '../talk/lead'
import { duePlan, showsMemory } from '../talk/memory'
import { spotlight } from '../talk/spotlight'
import { useMemory } from '../talk/useMemory'
import { useTalk } from '../talk/useTalk'
import type { Connection, HealthPayload, Tamagotchi } from '../types'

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
  const [phase, setPhase] = useState<Phase>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [connection, setConnection] = useState<Connection | null>(null)
  const [health, setHealth] = useState<HealthPayload | null>(null)
  const [pet, setPet] = useState<Tamagotchi | null>(null)
  const [compiling, setCompiling] = useState(false)
  const [compileDone, setCompileDone] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)

  const [deals, setDeals] = useState(loadDeals)
  const [sealedId, setSealedId] = useState<string | null>(null)
  useEffect(() => saveDeals(deals), [deals])

  const call = useTalk({
    onDeal(deal) {
      setDeals((current) => addDeal(current, deal))
      setSealedId(deal.id)
    },
    onPlan: (plan) => memory.addPlan(plan),
    onFocus: spotlight,
  })

  const connected = connection?.status === 'connected' && health && pet
  const onRemembered = useCallback((remembered: Deal[]) => {
    setDeals((current) => mergeDeals(current, remembered, loadRemovedIds()))
  }, [])
  const memory = useMemory(call, Boolean(connected), onRemembered)
  const due = memory.memory ? duePlan(memory.memory, memory.now) : undefined

  function removeDeal(id: string) {
    saveRemovedIds([...loadRemovedIds(), id])
    setDeals((current) => current.filter((d) => d.id !== id))
  }

  async function forgetEverything() {
    await memory.forget()
    setDeals([])
    setSealedId(null)
    saveRemovedIds([])
  }

  const loadData = useCallback(async () => {
    const [h, p] = await Promise.all([getHealth(), getTamagotchi()])
    setHealth(h)
    setPet(p)
  }, [])

  const load = useCallback(async () => {
    try {
      const conn = await getConnections()
      setConnection(conn)
      if (conn.status === 'connected') await loadData()
      setPhase('ready')
    } catch (err) {
      setLoadError((err as Error).message)
      setPhase('error')
    }
  }, [loadData])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  async function tryProvider(providerId: string) {
    setConnectError(null)
    try {
      await connectProvider(providerId)
    } catch (err) {
      setConnectError((err as Error).message)
    }
  }

  async function startDemo() {
    setConnectError(null)
    setCompileDone(false)
    setCompiling(true)
    try {
      const conn = await connectDemo()
      if (conn.status !== 'connected') throw new Error('The demo did not finish loading. Try again in a moment.')
      await loadData()
      setConnection(conn)
      setCompileDone(true)
      await wait(700)
    } catch (err) {
      setConnectError((err as Error).message)
    } finally {
      setCompiling(false)
    }
  }

  async function doDisconnect() {
    call.reset()
    setSealedId(null)
    await disconnect()
    setConnection({ provider: '', status: 'idle', last_fetched_at: null })
    setHealth(null)
    setPet(null)
    setConnectError(null)
  }

  const teaser = squadTeaserCopy()
  const sections = [
    { id: 'squad-nav', label: 'Squad', to: '/squad' },
    { id: 'pet', label: 'Your pet' },
    ...(connected ? [] : [{ id: 'connect', label: 'Connections' }]),
    { id: 'talk', label: 'Talk to Lumpi' },
    ...(connected && showsMemory(memory.memory) ? [{ id: 'memory', label: 'What we agreed' }] : []),
    ...(connected && deals.length ? [{ id: 'deals', label: 'Your deals' }] : []),
    ...(connected ? METRIC_SECTIONS : []),
  ]

  return (
    <div className="app" id="top">
      <Header connection={connection} sections={sections} onDisconnect={connected ? doDisconnect : undefined} />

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
                void load()
              }}
            >
              Try again
            </button>
          </div>
        ) : connected ? (
          <>
            <div className="grid">
              <Card id="pet" title="Your pet" className="card--pet">
                <PetCard data={health} pet={pet} call={call} sealedId={sealedId} />
              </Card>
              <TalkCard
                call={call}
                deals={deals}
                lead={due ? planQuestion(due.what) : bodyLead(health, pet)}
                isPlanDue={due !== undefined}
                phone={memory.memory?.can_phone ? memory : null}
              />
              {showsMemory(memory.memory) && (
                <MemoryCard memory={memory.memory} now={memory.now} onSettle={memory.settle} onForget={forgetEverything} />
              )}
              {deals.length > 0 && (
                <DealsCard
                  deals={deals}
                  data={health}
                  sealedId={sealedId}
                  onRemove={removeDeal}
                />
              )}
              <SleepCard data={health} />
              <StepsCard data={health} />
              <HeartCard data={health} />
              <HrvCard data={health} />
              <StressCard data={health} />
              <BodyBatteryCard data={health} />
              <WorkoutsCard data={health} />
              <SquatCard data={health} />
              <SquadTeaser line={teaser.line} />
            </div>
            <CallBar call={call} />
          </>
        ) : (
          <div className="grid">
            <Card id="pet" title="Your pet" className="card--pet">
              <DormantPetCard />
            </Card>
            <Card id="connect" title="Connections" className="card--connect">
              <ConnectCard onConnect={tryProvider} onStartDemo={startDemo} error={connectError} />
            </Card>
            <LockedTalkCard />
            {METRIC_SECTIONS.slice(0, 6).map((s) => (
              <LockedCard key={s.id} title={s.label} />
            ))}
            <SquadTeaser line={teaser.line} />
          </div>
        )}
      </main>
    </div>
  )
}

function SquadTeaser({ line }: { line: string }) {
  return (
    <Card id="squad-teaser" title="Squad and spots" className="card--teaser">
      <p className="muted">{line}</p>
      <Link className="btn btn--primary" to="/squad">
        Open Squad page →
      </Link>
    </Card>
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
