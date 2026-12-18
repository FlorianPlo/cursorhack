import type { RemoteAudioTrack, RemoteParticipant, RemoteTrack, TextStreamHandler } from 'livekit-client'
import type { Deal } from '../deals'
import { TalkError, type TalkSession } from './api'
import { parseLumpiEvent, type FocusSection } from './events'
import type { Plan } from './memory'
import { addChunk, finishTurn, type Turn } from './transcript'

type LiveKit = typeof import('./livekit')

export type AgentState = 'listening' | 'thinking' | 'speaking'

/** The user's own camera picture. */
export interface Preview {
  attach(element: HTMLMediaElement): HTMLMediaElement
  detach(element: HTMLMediaElement): HTMLMediaElement
}

export interface CallState {
  phase: 'idle' | 'connecting' | 'live' | 'ended' | 'error'
  /** Set while connecting: waiting for the microphone permission, or for Lumpi to join. */
  step: 'mic' | 'joining' | null
  /** Why the call ended or failed, written for the user. */
  message: string | null
  agent: AgentState
  reconnecting: boolean
  muted: boolean
  camera: 'off' | 'starting' | 'on'
  cameraError: string | null
  preview: Preview | null
  soundBlocked: boolean
  /** Only set near the end of the call. */
  minutesLeft: number | null
  turns: Turn[]
}

export interface CallDeps {
  loadLiveKit: () => Promise<LiveKit>
  createSession: (deals: Deal[], signal: AbortSignal) => Promise<TalkSession>
}

/** What Lumpi can make the dashboard do. */
export interface CallHandlers {
  onDeal: (deal: Deal) => void
  onPlan: (plan: Plan) => void
  onFocus: (section: FocusSection) => void
}

export type Call = ReturnType<typeof createCall>

const JOIN_TIMEOUT_MS = 40_000
/** How long to wait for the server to hang up after it said the call is over, before doing it here. */
const HANGUP_GRACE_MS = 15_000
const MINUTE_MS = 60_000

const NO_CONNECTION = "Couldn't reach Lumpi. Check your internet and try again."
const DROPPED = 'The connection dropped. Check your internet and try again.'
const NO_VOICE = "Lumpi's voice isn't working right now. Try again in a few minutes."
const NO_SHOW = "Lumpi didn't pick up. Try again in a moment."
const LEFT = 'Lumpi left the call.'
const TIME_UP = "That's all the time for this call. You can start another one."
const FINISHED = 'Call ended. Talk soon.'

/** Lumpi must hear the user and not the room, its own voice included. */
const MICROPHONE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true }

const IDLE: CallState = {
  phase: 'idle',
  step: null,
  message: null,
  agent: 'listening',
  reconnecting: false,
  muted: false,
  camera: 'off',
  cameraError: null,
  preview: null,
  soundBlocked: false,
  minutesLeft: null,
  turns: [],
}

function deviceMessage(err: unknown, device: 'microphone' | 'camera'): string {
  switch ((err as Error | undefined)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return `Your ${device} is blocked. Allow it for this page in your browser settings, then try again.`
    case 'NotFoundError':
    case 'OverconstrainedError':
      return `No ${device} found. Connect one, then try again.`
    case 'NotReadableError':
      return `Another app is using your ${device}. Close it, then try again.`
    default:
      return `Your browser couldn't open the ${device}. Try again, or use another browser.`
  }
}

/** Percept-1 is in the room too. It works for the agent, so it is never treated as Lumpi itself. */
const isLumpi = (p: RemoteParticipant) => p.isAgent && !p.attributes['lk.publish_on_behalf']

/** Everything one call holds on to. Closing it releases the lot, whatever phase it is in. */
interface Run {
  closed: boolean
  cleanups: (() => unknown)[]
  toggleMute?: () => void
  toggleCamera?: () => Promise<void>
  startAudio?: () => Promise<void>
  level?: () => number
}

/**
 * One voice call at a time: idle → connecting → live → ended or error, and back to connecting.
 * Lives outside React, so a transcript that updates many times a second only re-renders the
 * components that read it.
 */
export function createCall(deps: CallDeps) {
  let state = IDLE
  let run: Run | null = null
  let handlers: CallHandlers | null = null
  const listeners = new Set<() => void>()

  function set(patch: Partial<CallState>) {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }

  function close(r: Run, phase: 'ended' | 'error' | 'idle', message: string | null = null) {
    if (r.closed) return
    r.closed = true
    run = null
    for (const cleanup of r.cleanups.reverse()) {
      try {
        void Promise.resolve(cleanup()).catch(() => {})
      } catch {
        /* One failed cleanup must not keep the others from running. */
      }
    }
    set(phase === 'idle' ? IDLE : { ...IDLE, phase, message, turns: state.turns })
  }

  /** Starts a call. Does nothing while one is running. */
  async function start(deals: Deal[]) {
    if (run) return
    const r: Run = { closed: false, cleanups: [] }
    run = r
    const after = (ms: number, fn: () => void) => {
      const timer = setTimeout(fn, ms)
      r.cleanups.push(() => clearTimeout(timer))
    }
    set({ ...IDLE, phase: 'connecting', step: 'mic' })

    try {
      const lk = await deps.loadLiveKit().catch(() => {
        throw new TalkError(NO_CONNECTION)
      })
      if (r.closed) return

      // Ask for the microphone before anything else: no permission, no session used up.
      const mic = await lk.createLocalAudioTrack(MICROPHONE).catch((err: unknown) => {
        throw new TalkError(deviceMessage(err, 'microphone'))
      })
      if (r.closed) return mic.stop()
      r.cleanups.push(() => mic.stop())
      r.toggleMute = () => {
        const muted = !state.muted
        set({ muted })
        ;(muted ? mic.mute() : mic.unmute()).catch(() => r.closed || set({ muted: mic.isMuted }))
      }
      set({ step: 'joining' })

      const abort = new AbortController()
      r.cleanups.push(() => abort.abort())
      const session = await deps.createSession(deals, abort.signal)
      if (r.closed) return

      const room = new lk.Room()
      r.cleanups.push(() => room.disconnect())
      const readAgentState = wire(r, lk, room, session.max_minutes, after)

      await room.connect(session.server_url, session.participant_token)
      if (r.closed) return
      after(JOIN_TIMEOUT_MS, () => state.phase === 'connecting' && close(r, 'error', NO_SHOW))
      // Nothing is announced for participants who were there first.
      room.remoteParticipants.forEach(readAgentState)
      await room.localParticipant.publishTrack(mic)
      // A rejection means the browser wants a tap first; soundBlocked then offers one.
      await room.startAudio().catch(() => {})
    } catch (err) {
      close(r, 'error', err instanceof TalkError ? err.message : NO_CONNECTION)
    }
  }

  /** Connects room events to the state. Returns the check for whether Lumpi is ready. */
  function wire(
    r: Run,
    lk: LiveKit,
    room: InstanceType<LiveKit['Room']>,
    maxMinutes: number,
    after: (ms: number, fn: () => void) => unknown,
  ) {
    const { DisconnectReason, RoomEvent, Track } = lk
    /** Set once the server announced the end. */
    let goodbye: string | null = null
    let streams = 0

    function goLive() {
      if (state.phase !== 'connecting') return
      set({ phase: 'live', step: null })
      if (!(maxMinutes > 0)) return
      for (const left of [2, 1]) {
        if (maxMinutes > left) after((maxMinutes - left) * MINUTE_MS, () => set({ minutesLeft: left }))
      }
      // The server ends the call. This is only for the case where it doesn't.
      after(maxMinutes * MINUTE_MS + HANGUP_GRACE_MS, () => close(r, 'ended', TIME_UP))
    }

    function readAgentState(p: RemoteParticipant) {
      if (r.closed || !isLumpi(p)) return
      const value = p.attributes['lk.agent.state']
      if (!value || value === 'initializing') return
      set({ agent: value === 'speaking' || value === 'thinking' ? value : 'listening' })
      // "listening" is already set while Percept-1 is still joining. Only the greeting proves it's there.
      if (value !== 'listening') goLive()
    }

    function play(track: RemoteTrack, p: RemoteParticipant) {
      if (r.closed || track.kind !== Track.Kind.Audio) return
      track.attach()
      r.cleanups.push(() => track.detach())
      if (!isLumpi(p)) return
      try {
        const { analyser, cleanup } = lk.createAudioAnalyser(track as RemoteAudioTrack, { fftSize: 512 })
        const samples = new Float32Array(analyser.fftSize)
        r.cleanups.push(cleanup)
        r.level = () => {
          analyser.getFloatTimeDomainData(samples)
          const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
          return Math.min(1, rms * 6)
        }
      } catch {
        /* No Web Audio: the mouth moves on its own rhythm instead. */
      }
    }

    const onTranscript: TextStreamHandler = async (reader, { identity }) => {
      const stream = ++streams
      const { id, attributes } = reader.info
      const segment = attributes?.['lk.segment_id'] || id
      const trackId = attributes?.['lk.transcribed_track_id']
      const isUser =
        identity === room.localParticipant.identity ||
        (trackId !== undefined && room.localParticipant.trackPublications.has(trackId))
      const who = isUser ? 'user' : 'lumpi'
      try {
        for await (const text of reader) {
          if (r.closed) return
          if (who === 'lumpi') goLive()
          set({ turns: addChunk(state.turns, { segment, who, stream, text }) })
        }
      } catch {
        /* The stream was cut off. What arrived is still worth showing. */
      }
      // The closing attributes are merged into info once the stream ends.
      const isFinal = who === 'lumpi' || reader.info.attributes?.['lk.transcription_final'] === 'true'
      if (!r.closed && isFinal) set({ turns: finishTurn(state.turns, segment) })
    }

    const onEvent: TextStreamHandler = async (reader) => {
      const event = parseLumpiEvent(await reader.readAll().catch(() => ''))
      if (r.closed || !event) return
      if (event.type === 'deal') handlers?.onDeal(event.deal)
      else if (event.type === 'plan') handlers?.onPlan(event.plan)
      else if (event.type === 'focus') handlers?.onFocus(event.section)
      else if (event.type === 'error') close(r, 'error', NO_VOICE)
      else {
        // Lumpi may still be saying goodbye, so let the server hang up.
        goodbye = event.reason === 'finished' ? FINISHED : TIME_UP
        after(HANGUP_GRACE_MS, () => close(r, 'ended', goodbye))
      }
    }

    room.registerTextStreamHandler('lk.transcription', onTranscript)
    room.registerTextStreamHandler('lumpi.event', onEvent)
    room
      .on(RoomEvent.ParticipantConnected, readAgentState)
      .on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => readAgentState(p as RemoteParticipant))
      .on(RoomEvent.TrackSubscribed, (track, _pub, p) => play(track, p))
      .on(RoomEvent.TrackUnsubscribed, (track) => void track.detach())
      .on(RoomEvent.AudioPlaybackStatusChanged, () => r.closed || set({ soundBlocked: !room.canPlaybackAudio }))
      .on(RoomEvent.Reconnecting, () => r.closed || set({ reconnecting: true }))
      .on(RoomEvent.Reconnected, () => r.closed || set({ reconnecting: false }))
      .on(RoomEvent.ParticipantDisconnected, (p) => isLumpi(p) && hungUp())
      .on(RoomEvent.Disconnected, (reason) => {
        const onPurpose = reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.PARTICIPANT_REMOVED
        if (goodbye || onPurpose) hungUp()
        else close(r, 'error', state.phase === 'live' ? DROPPED : NO_CONNECTION)
      })

    function hungUp() {
      if (state.phase === 'connecting') close(r, 'error', NO_SHOW)
      else close(r, 'ended', goodbye ?? LEFT)
    }

    r.startAudio = () => room.startAudio()

    r.toggleCamera = async () => {
      if (state.camera === 'starting') return
      if (state.preview) {
        const track = state.preview as Awaited<ReturnType<LiveKit['createLocalVideoTrack']>>
        set({ camera: 'off', preview: null })
        track.stop()
        await room.localParticipant.unpublishTrack(track).catch(() => {})
        return
      }
      set({ camera: 'starting', cameraError: null })
      try {
        const track = await lk.createLocalVideoTrack()
        if (r.closed) return track.stop()
        r.cleanups.push(() => track.stop())
        try {
          await room.localParticipant.publishTrack(track)
        } catch (err) {
          track.stop()
          throw err
        }
        if (!r.closed) set({ camera: 'on', preview: track })
      } catch (err) {
        if (!r.closed) set({ camera: 'off', cameraError: deviceMessage(err, 'camera') })
      }
    }

    return readAgentState
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    setHandlers: (next: CallHandlers) => void (handlers = next),
    start,
    /** Hangs up. Cancelling before Lumpi answered goes back to the start. Safe in any phase. */
    end: () => run && close(run, state.phase === 'live' ? 'ended' : 'idle'),
    /** Hangs up and forgets the last call. */
    reset() {
      if (run) close(run, 'idle')
      else if (state !== IDLE) set(IDLE)
    },
    toggleMute: () => run?.toggleMute?.(),
    toggleCamera: () => run?.toggleCamera?.(),
    /** Must be called from a tap: that is what browsers want before they play sound. */
    startAudio: () => void run?.startAudio?.().catch(() => {}),
    /** How loud Lumpi is right now, 0 to 1. Null when it can't be measured. */
    level: () => run?.level?.() ?? null,
  }
}
