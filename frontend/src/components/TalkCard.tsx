import { useEffect, useRef, useState } from 'react'
import { getTalkAvailable } from '../talk/api'
import type { Call, CallState, Preview } from '../talk/call'
import { useCallState } from '../talk/useTalk'
import type { Deal } from '../deals'
import type { LumpiMemory } from '../talk/useMemory'
import { Card } from './Card'
import { callAnnouncement, callStatus, isInCall, timeLeft } from './petLook'

/** A double click must not start a call and end it again, or the other way round. */
const DOUBLE_CLICK_MS = 600

export function LockedTalkCard() {
  return (
    <Card id="talk" title="Talk to Lumpi" className="card--locked card--talk">
      <p className="muted">Connect your watch first. Then Lumpi can talk with you about your day.</p>
    </Card>
  )
}

interface TalkCardProps {
  call: Call
  deals: Deal[]
  /** What Lumpi opens with: how the body is, or the plan that is due. */
  lead: string
  /** Whether the lead asks about a plan. That stays worth asking after a call. */
  isPlanDue: boolean
  /** Only for the owner of the phone, the only one Lumpi can ring. */
  phone: Pick<LumpiMemory, 'isRinging' | 'callPhone'> | null
}

export function TalkCard({ call, deals, lead, isPlanDue, phone }: TalkCardProps) {
  const state = useCallState(call)
  /** Null until the first answer. */
  const [available, setAvailable] = useState<boolean | null>(null)
  const [check, setCheck] = useState({ count: 1, done: 0 })
  const lastClick = useRef(-Infinity)

  useEffect(() => {
    const ctrl = new AbortController()
    void getTalkAvailable(ctrl.signal).then((yes) => {
      if (ctrl.signal.aborted) return
      setAvailable(yes)
      setCheck((c) => ({ ...c, done: check.count }))
    })
    return () => ctrl.abort()
  }, [check.count])

  const inCall = isInCall(state)

  function toggleCall(e: React.MouseEvent) {
    const isRepeat = e.timeStamp - lastClick.current < DOUBLE_CLICK_MS
    lastClick.current = e.timeStamp
    if (isRepeat) return
    if (inCall) call.end()
    else void call.start(deals)
  }

  if (available === false && !inCall) {
    return (
      <Card id="talk" title="Talk to Lumpi" className="card--talk">
        <p className="muted" role="status">
          Lumpi can't talk right now. Everything else works as usual.
        </p>
        <button
          className="btn btn--ghost btn--small talk__retry"
          type="button"
          onClick={() => setCheck((c) => ({ ...c, count: c.count + 1 }))}
        >
          {check.done < check.count ? 'Checking…' : 'Check again'}
        </button>
      </Card>
    )
  }

  const startLabel = state.phase === 'error' ? 'Try again' : state.phase === 'ended' ? 'Talk again' : 'Talk now'

  return (
    <Card id="talk" title="Talk to Lumpi" className={`card--talk ${inCall ? 'card--in-call' : ''}`}>
      <span className="visually-hidden" role="status">
        {callAnnouncement(state)}
      </span>
      {state.phase !== 'idle' && (
        <p className="talk__status">
          {inCall && <StatusDot state={state} />}
          <span className={state.phase === 'error' ? 'bad' : undefined}>{callStatus(state)}</span>
        </p>
      )}

      {(state.phase === 'idle' || (isPlanDue && !inCall)) && <p className="talk__lead">{lead}</p>}

      <button
        className={`btn talk__main ${inCall ? 'btn--end' : 'btn--primary'}`}
        type="button"
        disabled={available === null && !inCall}
        onClick={toggleCall}
      >
        {inCall ? <HangUpIcon /> : <MicIcon />}
        {inCall ? (state.phase === 'live' ? 'End call' : 'Cancel') : startLabel}
      </button>

      {phone && !inCall && <PhoneButton {...phone} />}

      {state.phase === 'live' && <CallControls call={call} state={state} />}

      {!inCall && (
        <p className="hint">
          Your voice, your camera if you turn it on, and your health data go to LiveKit and Mazed to run the call.
        </p>
      )}

      <details className="talk__prompts" open>
        <summary>Try asking Lumpi</summary>
        <ul>
          <li>“Why am I so tired today?”</li>
          <li>“Can you show me how I slept this week?”</li>
          <li>“Can I sleep in on Saturday if I walk 2,000 steps today?”</li>
          <li>“What if I walk 6,000 steps instead?”</li>
        </ul>
      </details>

      {(state.phase === 'live' || state.turns.length > 0) && <Transcript turns={state.turns} />}
    </Card>
  )
}

function PhoneButton({ isRinging, callPhone }: Pick<LumpiMemory, 'isRinging' | 'callPhone'>) {
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = asking || isRinging

  async function ring() {
    if (busy) return
    setAsking(true)
    setError(null)
    await callPhone().catch((err: Error) => setError(err.message))
    setAsking(false)
  }

  return (
    <>
      <button className="btn btn--ghost" type="button" aria-disabled={busy} onClick={ring}>
        Call my phone
      </button>
      <p className={`hint ${error ? 'bad' : ''}`} role="status" hidden={!busy && !error}>
        {error ?? (busy ? 'Ringing your phone…' : '')}
      </p>
    </>
  )
}

function StatusDot({ state }: { state: CallState }) {
  return <span className={`talk__dot talk__dot--${state.phase === 'live' ? state.agent : 'connecting'}`} aria-hidden="true" />
}

function CallControls({ call, state }: { call: Call; state: CallState }) {
  const { camera, cameraError, preview, muted, soundBlocked, minutesLeft } = state
  return (
    <>
      {soundBlocked && (
        <button className="btn btn--primary" type="button" onClick={call.startAudio}>
          Turn on sound
        </button>
      )}
      <div className="talk__controls">
        <button className={`btn btn--ghost btn--small ${muted ? 'btn--muted' : ''}`} type="button" onClick={call.toggleMute}>
          <MicIcon off={muted} />
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <button className="btn btn--ghost btn--small" type="button" onClick={call.toggleCamera} aria-disabled={camera === 'starting'}>
          <CameraIcon />
          {camera === 'on' ? 'Stop camera' : 'Start camera'}
        </button>
      </div>
      {preview && <SelfPreview preview={preview} />}
      {cameraError ? (
        <p className="hint bad" role="alert">
          {cameraError}
        </p>
      ) : (
        <p className="hint">
          {preview ? 'Lumpi can see this. Try your lunch, or your squat form.' : 'Turn on the camera to show Lumpi your lunch or your squat form.'}
        </p>
      )}
      {minutesLeft !== null && <p className="hint">{timeLeft(minutesLeft)}</p>}
    </>
  )
}

function SelfPreview({ preview }: { preview: Preview }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const element = video.current!
    preview.attach(element)
    return () => void preview.detach(element)
  }, [preview])
  return <video ref={video} className="talk__preview" autoPlay playsInline muted aria-label="Your camera" />
}

/** Readable at any time, but not announced: Lumpi already says it out loud. */
function Transcript({ turns }: Pick<CallState, 'turns'>) {
  return (
    <div className="transcript" role="region" aria-label="Transcript" tabIndex={0}>
      {turns.length === 0 ? (
        <p className="hint">What you both say shows up here.</p>
      ) : (
        <ul className="transcript__turns">
          {turns.map((t) => (
            <li key={t.id} className={`transcript__turn transcript__turn--${t.who}`}>
              <span className="transcript__who">{t.who === 'user' ? 'You' : 'Lumpi'}</span>
              <span className="transcript__text">{t.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Keeps the call in reach while its card is scrolled away, for example after Lumpi points at another card. */
export function CallBar({ call }: { call: Call }) {
  const state = useCallState(call)
  const inCall = isInCall(state)
  const [cardVisible, setCardVisible] = useState(true)

  useEffect(() => {
    const card = document.getElementById('talk')
    if (!inCall || !card) return
    const observer = new IntersectionObserver(([entry]) => setCardVisible(entry.isIntersecting), { threshold: 0.25 })
    observer.observe(card)
    return () => {
      observer.disconnect()
      setCardVisible(true)
    }
  }, [inCall])

  if (!inCall || cardVisible) return null
  return (
    <div className="call-bar" role="group" aria-label="Call with Lumpi">
      <StatusDot state={state} />
      <a className="call-bar__status" href="#talk">
        {callStatus(state)}
      </a>
      {state.phase === 'live' && (
        <button
          className={`btn btn--ghost btn--icon ${state.muted ? 'btn--muted' : ''}`}
          type="button"
          onClick={call.toggleMute}
          aria-label={state.muted ? 'Unmute' : 'Mute'}
        >
          <MicIcon off={state.muted} />
        </button>
      )}
      <button className="btn btn--end btn--small" type="button" onClick={call.end}>
        End
      </button>
    </div>
  )
}

function MicIcon({ off = false }: { off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      {off && <path d="M4 4 L20 20" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  )
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="2.5" y="6" width="13" height="12" rx="3" fill="currentColor" />
      <path d="M17 11 L21.5 8 V16 L17 13 Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function HangUpIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" />
    </svg>
  )
}
