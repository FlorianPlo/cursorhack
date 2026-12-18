import { DisconnectReason, RoomEvent, Track } from 'livekit-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TalkError } from './api'
import { createCall, type CallDeps } from './call'

type Listener = (...args: unknown[]) => void

class FakeTrack {
  kind = Track.Kind.Audio
  isMuted = false
  attached = 0
  stop = vi.fn()
  attach = () => void this.attached++
  detach = () => void (this.attached = 0)
  mute = async () => void (this.isMuted = true)
  unmute = async () => void (this.isMuted = false)
}

class FakeRoom {
  static last: FakeRoom
  listeners = new Map<string, Listener[]>()
  handlers = new Map<string, Listener>()
  remoteParticipants = new Map<string, unknown>()
  localParticipant = {
    identity: 'me',
    trackPublications: new Map([['TR_mic', {}]]),
    publishTrack: vi.fn(async () => {}),
    unpublishTrack: vi.fn(async () => {}),
  }
  canPlaybackAudio = true
  connect = vi.fn(async () => {})
  disconnect = vi.fn(async () => {})
  startAudio = vi.fn(async () => {})
  constructor() {
    FakeRoom.last = this
  }
  on(event: string, fn: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn])
    return this
  }
  emit(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((fn) => fn(...args))
  }
  registerTextStreamHandler(topic: string, fn: Listener) {
    this.handlers.set(topic, fn)
  }
}

const lumpi = (state: string) => ({ identity: 'agent', isAgent: true, attributes: { 'lk.agent.state': state } })
const percept = { identity: 'percept-1-x', isAgent: true, attributes: { 'lk.publish_on_behalf': 'agent', 'lk.agent.state': 'listening' } }
const flush = () => vi.advanceTimersByTimeAsync(0)

let mic: FakeTrack
let camera: FakeTrack
const createLocalAudioTrack = vi.fn()
const createLocalVideoTrack = vi.fn()
const createSession = vi.fn<CallDeps['createSession']>()
const onDeal = vi.fn()
const onFocus = vi.fn()
const onPlan = vi.fn()

function newCall() {
  const livekit = {
    Room: FakeRoom,
    RoomEvent,
    Track,
    DisconnectReason,
    createLocalAudioTrack,
    createLocalVideoTrack,
    createAudioAnalyser: () => {
      throw new Error('no Web Audio in tests')
    },
  }
  const call = createCall({ loadLiveKit: async () => livekit as never, createSession })
  call.setHandlers({ onDeal, onFocus, onPlan })
  return call
}

async function liveCall() {
  const call = newCall()
  await call.start([])
  FakeRoom.last.emit(RoomEvent.ParticipantConnected, lumpi('speaking'))
  expect(call.getState().phase).toBe('live')
  return { call, room: FakeRoom.last }
}

function sendEvent(room: FakeRoom, event: unknown) {
  room.handlers.get('lumpi.event')!({ readAll: async () => JSON.stringify(event) }, { identity: 'agent' })
  return flush()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mic = new FakeTrack()
  camera = new FakeTrack()
  createLocalAudioTrack.mockImplementation(async () => mic)
  createLocalVideoTrack.mockImplementation(async () => camera)
  createSession.mockImplementation(async () => ({ server_url: 'wss://x', participant_token: 't', max_minutes: 10 }))
})
afterEach(() => void vi.useRealTimers())

describe('call', () => {
  it('goes live once Lumpi is ready, and hangs up cleanly', async () => {
    const call = newCall()
    const starting = call.start([])
    expect(call.getState()).toMatchObject({ phase: 'connecting', step: 'mic' })
    await starting
    const room = FakeRoom.last
    room.emit(RoomEvent.ParticipantConnected, percept)
    room.emit(RoomEvent.ParticipantConnected, lumpi('initializing'))
    room.emit(RoomEvent.ParticipantAttributesChanged, {}, lumpi('listening'))
    expect(call.getState()).toMatchObject({ phase: 'connecting', step: 'joining' })
    room.emit(RoomEvent.ParticipantAttributesChanged, {}, lumpi('speaking'))
    expect(call.getState()).toMatchObject({ phase: 'live', agent: 'speaking' })

    const voice = new FakeTrack()
    const sounds = new FakeTrack()
    room.emit(RoomEvent.TrackSubscribed, voice, {}, lumpi('speaking'))
    room.emit(RoomEvent.TrackSubscribed, sounds, {}, percept)
    expect([voice.attached, sounds.attached]).toEqual([1, 1])

    call.end()
    expect(call.getState()).toMatchObject({ phase: 'ended', message: null })
    expect(mic.stop).toHaveBeenCalled()
    expect(room.disconnect).toHaveBeenCalled()
    expect([voice.attached, sounds.attached]).toEqual([0, 0])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores a second start while one is running', async () => {
    const call = newCall()
    await Promise.all([call.start([]), call.start([])])
    expect(createSession).toHaveBeenCalledTimes(1)
  })

  it('explains a blocked microphone without using up a session', async () => {
    createLocalAudioTrack.mockRejectedValue(Object.assign(new Error(), { name: 'NotAllowedError' }))
    const call = newCall()
    await call.start([])
    expect(call.getState().phase).toBe('error')
    expect(call.getState().message).toContain('microphone is blocked')
    expect(createSession).not.toHaveBeenCalled()
  })

  it("shows the server's message when there is no session, and can try again", async () => {
    createSession.mockRejectedValueOnce(new TalkError('Lumpi is busy. Try again in a minute.'))
    const call = newCall()
    await call.start([])
    expect(call.getState()).toMatchObject({ phase: 'error', message: 'Lumpi is busy. Try again in a minute.' })
    expect(mic.stop).toHaveBeenCalled()
    await call.start([])
    expect(call.getState().phase).toBe('connecting')
  })

  it('releases the microphone when cancelled while the browser is still asking', async () => {
    let allow!: (track: FakeTrack) => void
    createLocalAudioTrack.mockReturnValue(new Promise((resolve) => (allow = resolve)))
    const call = newCall()
    const starting = call.start([])
    await flush()
    call.end()
    allow(mic)
    await starting
    expect(mic.stop).toHaveBeenCalled()
    expect(createSession).not.toHaveBeenCalled()
    expect(call.getState().phase).toBe('idle')
  })

  it('leaves the room when cancelled while joining', async () => {
    const call = newCall()
    let failConnect!: (err: Error) => void
    const original = FakeRoom.prototype.on
    const spy = vi.spyOn(FakeRoom.prototype, 'on').mockImplementation(function (this: FakeRoom, event, fn) {
      this.connect.mockReturnValue(new Promise((_, reject) => (failConnect = reject)))
      return original.call(this, event, fn)
    })
    const starting = call.start([])
    await flush()
    spy.mockRestore()
    call.reset()
    expect(FakeRoom.last.disconnect).toHaveBeenCalled()
    failConnect(new Error('cancelled'))
    await starting
    expect(call.getState().phase).toBe('idle')
    expect(mic.stop).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up when Lumpi never shows', async () => {
    const call = newCall()
    await call.start([])
    await vi.advanceTimersByTimeAsync(40_000)
    expect(call.getState()).toMatchObject({ phase: 'error', message: "Lumpi didn't pick up. Try again in a moment." })
    expect(FakeRoom.last.disconnect).toHaveBeenCalled()
  })

  it('tells apart Lumpi leaving, time running out and a lost connection', async () => {
    const left = await liveCall()
    left.room.emit(RoomEvent.ParticipantDisconnected, percept)
    expect(left.call.getState().phase).toBe('live')
    left.room.emit(RoomEvent.ParticipantDisconnected, lumpi('listening'))
    expect(left.call.getState()).toMatchObject({ phase: 'ended', message: 'Lumpi left the call.' })

    const timeUp = await liveCall()
    await sendEvent(timeUp.room, { type: 'ended', reason: 'time_limit' })
    timeUp.room.emit(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED)
    expect(timeUp.call.getState().phase).toBe('ended')
    expect(timeUp.call.getState().message).toContain('all the time')

    const finished = await liveCall()
    await sendEvent(finished.room, { type: 'ended', reason: 'finished' })
    finished.room.emit(RoomEvent.ParticipantDisconnected, lumpi('listening'))
    expect(finished.call.getState()).toMatchObject({ phase: 'ended', message: 'Call ended. Talk soon.' })

    const lost = await liveCall()
    lost.room.emit(RoomEvent.Reconnecting)
    expect(lost.call.getState()).toMatchObject({ phase: 'live', reconnecting: true })
    lost.room.emit(RoomEvent.Disconnected, undefined)
    expect(lost.call.getState().phase).toBe('error')
  })

  it('shows the time left near the end, and hangs up if the server does not', async () => {
    const { call } = await liveCall()
    await vi.advanceTimersByTimeAsync(7 * 60_000)
    expect(call.getState().minutesLeft).toBeNull()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(call.getState().minutesLeft).toBe(2)
    await vi.advanceTimersByTimeAsync(2.5 * 60_000)
    expect(call.getState().phase).toBe('ended')
  })

  it('passes on deals and focus, and stops when there is no voice', async () => {
    const { call, room } = await liveCall()
    const deal = { id: 'a', metric: 'steps', target: 6000, day: '2026-12-18', reward: 'Sleep in', created_at: '2026-12-18T14:00:00Z' }
    await sendEvent(room, { type: 'deal', deal })
    const plan = { id: 'p', what: 'Take a nap', check_at: '2026-12-18T15:30:00+01:00', status: 'open', created_at: '2026-12-18T14:00:00Z' }
    await sendEvent(room, { type: 'plan', plan })
    expect(onPlan).toHaveBeenCalledWith(plan)
    await sendEvent(room, { type: 'focus', section: 'sleep' })
    expect(onDeal).toHaveBeenCalledWith(deal)
    expect(onFocus).toHaveBeenCalledWith('sleep')
    await sendEvent(room, { type: 'error', code: 'voice_unavailable' })
    expect(call.getState().phase).toBe('error')
  })

  it('knows who said what', async () => {
    const { call, room } = await liveCall()
    const send = (identity: string, segment: string, texts: string[], attributes = {}) => {
      const info = { id: segment, attributes: { 'lk.segment_id': segment, ...attributes } }
      const reader = { info, async *[Symbol.asyncIterator]() { yield* texts } }
      return room.handlers.get('lk.transcription')!(reader, { identity })
    }
    await send('me', 'U1', ['Hi Lumpi'], { 'lk.transcription_final': 'true' })
    await send('agent', 'A1', ['Hey', ' you.'])
    await send('agent', 'U2', ['So tired'], { 'lk.transcribed_track_id': 'TR_mic' })
    expect(call.getState().turns).toMatchObject([
      { who: 'user', text: 'Hi Lumpi', final: true },
      { who: 'lumpi', text: 'Hey you.', final: true },
      { who: 'user', text: 'So tired', final: false },
    ])
  })

  it('shows a missing voice as an error, not as a call that ended', async () => {
    const call = newCall()
    await call.start([])
    FakeRoom.last.emit(RoomEvent.ParticipantConnected, lumpi('listening'))
    await sendEvent(FakeRoom.last, { type: 'error', code: 'voice_unavailable' })
    expect(call.getState()).toMatchObject({ phase: 'error', turns: [] })
    expect(call.getState().message).toContain("voice isn't working")
  })

  it('turns the camera light off when it stops, or when the call ends while it starts', async () => {
    const { call, room } = await liveCall()
    await call.toggleCamera()
    expect(call.getState().camera).toBe('on')
    await call.toggleCamera()
    expect(call.getState()).toMatchObject({ camera: 'off', preview: null })
    expect(camera.stop).toHaveBeenCalledTimes(1)
    expect(room.localParticipant.unpublishTrack).toHaveBeenCalled()

    const late = new FakeTrack()
    let allow!: (track: FakeTrack) => void
    createLocalVideoTrack.mockReturnValue(new Promise((resolve) => (allow = resolve)))
    const starting = call.toggleCamera()
    call.end()
    allow(late)
    await starting
    expect(late.stop).toHaveBeenCalled()
  })
})
