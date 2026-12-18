import { useRef, useState } from 'react'
import { callResult, CALL_REASON, friendlyTime, planTime } from '../talk/lead'
import { hasContent, openPlans, type Memory, type PastCall, type Plan } from '../talk/memory'
import type { LumpiMemory } from '../talk/useMemory'
import { Card } from './Card'

const CALLS_SHOWN = 3

interface MemoryCardProps {
  memory: Memory
  now: number
  onSettle: LumpiMemory['settle']
  onForget: () => Promise<void>
}

export function MemoryCard({ memory, now, onSettle, onForget }: MemoryCardProps) {
  const [note, setNote] = useState<{ text: string; isError?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const plans = openPlans(memory)
  const calls = memory.calls.slice(0, CALLS_SHOWN)

  /** One change at a time. The pressed button goes away, so the focus moves to the list. */
  async function run(action: () => Promise<void>, done: string) {
    if (busy) return
    setBusy(true)
    setNote(null)
    try {
      await action()
      setNote({ text: done })
      body.current?.focus()
    } catch (err) {
      setNote({ text: (err as Error).message, isError: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card id="memory" title="What we agreed">
      <div className="memory__list" ref={body} tabIndex={-1} aria-labelledby="memory-title">
        {plans.length > 0 ? (
          <ul className="memory__list">
            {plans.map((plan) => (
              <PlanRow
                key={plan.id}
                plan={plan}
                now={now}
                busy={busy}
                onSettle={(status) =>
                  run(() => onSettle(plan.id, status), status === 'done' ? 'Good. That helped me.' : 'Okay. We find another time.')
                }
              />
            ))}
          </ul>
        ) : (
          <p className="muted">No open plans. We make one in the next call.</p>
        )}

        <p className={`hint ${note?.isError ? 'bad' : ''}`} role="status" hidden={!note}>
          {note?.text}
        </p>

        {calls.length > 0 && (
          <>
            <h3 className="memory__heading">Last calls</h3>
            <ul className="memory__list">
              {calls.map((c) => (
                <CallRow key={c.id} call={c} now={now} />
              ))}
            </ul>
          </>
        )}

        {hasContent(memory) && <ForgetButton busy={busy} onForget={() => run(onForget, 'All forgotten.')} />}
      </div>
    </Card>
  )
}

interface PlanRowProps {
  plan: Plan
  now: number
  busy: boolean
  onSettle: (status: 'done' | 'missed') => void
}

function PlanRow({ plan, now, busy, onSettle }: PlanRowProps) {
  const isDue = Date.parse(plan.check_at) <= now
  return (
    <li className={`plan ${isDue ? 'plan--due' : ''}`}>
      <div>
        <p className="plan__what">{plan.what[0].toUpperCase() + plan.what.slice(1)}</p>
        <p className="hint">{planTime(plan.check_at, now)}</p>
      </div>
      <div className="memory__buttons">
        <button
          className="btn btn--ghost btn--small"
          type="button"
          aria-disabled={busy}
          onClick={() => onSettle('done')}
          aria-label={`We did it: ${plan.what}`}
        >
          We did it
        </button>
        <button
          className="btn btn--ghost btn--small"
          type="button"
          aria-disabled={busy}
          onClick={() => onSettle('missed')}
          aria-label={`We didn't: ${plan.what}`}
        >
          We didn't
        </button>
      </div>
    </li>
  )
}

function CallRow({ call, now }: { call: PastCall; now: number }) {
  return (
    <li className="past-call">
      <p className="hint">
        {friendlyTime(call.started_at, now)} · {call.channel === 'phone' ? 'Phone' : 'Web'} · {CALL_REASON[call.reason]}
      </p>
      <p className={`past-call__summary ${call.outcome === 'done' ? '' : 'muted'}`}>{callResult(call)}</p>
    </li>
  )
}

function ForgetButton({ busy, onForget }: { busy: boolean; onForget: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button className="memory__forget" type="button" onClick={() => setAsking(true)}>
        Forget everything
      </button>
    )
  }
  return (
    <div className="plan" role="group" aria-label="Forget everything">
      <p className="hint">This deletes our calls, plans and deals for good.</p>
      <div className="memory__buttons">
        <button className="btn btn--ghost btn--small" type="button" autoFocus onClick={() => setAsking(false)}>
          Keep them
        </button>
        <button
          className="btn btn--end btn--small"
          type="button"
          aria-disabled={busy}
          onClick={() => void onForget().then(() => setAsking(false))}
        >
          Forget everything
        </button>
      </div>
    </div>
  )
}
