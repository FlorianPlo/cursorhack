import type { CallState } from '../talk/call'
import { currentPage } from '../talk/transcript'
import type { PetState } from '../types'

export const PET_LOOK: Record<PetState, { color: string; line: string; label: string }> = {
  happy: { color: '#C8F25A', line: "I'm rested and strong. Let's use it.", label: 'Happy' },
  okay: { color: '#9BD88A', line: "I'm doing okay. A walk would do us good.", label: 'Okay' },
  tired: { color: '#A9B98A', line: "I'm running low. We need more sleep tonight.", label: 'Tired' },
  sick: { color: '#8FA39A', line: "I'm worn out. Rest and water come first.", label: 'Sick' },
  asleep: { color: '#A7A3D9', line: "I'm asleep.", label: 'Asleep' },
}

export const isInCall = ({ phase }: CallState) => phase === 'connecting' || phase === 'live'

/** One line on how the call is going. */
export function callStatus({ phase, step, message, reconnecting, muted, agent }: CallState): string {
  if (phase === 'idle') return ''
  if (phase === 'connecting') return step === 'mic' ? 'Allow the microphone when your browser asks.' : 'Calling Lumpi…'
  if (phase !== 'live') return message ?? 'Call ended.'
  if (reconnecting) return 'Reconnecting…'
  if (muted) return "You're muted"
  if (agent === 'thinking') return 'Lumpi is thinking'
  return agent === 'speaking' ? 'Lumpi is talking' : 'Lumpi is listening'
}

/** What screen readers announce. Leaves out who is talking: that changes every few seconds and can be heard. */
export function callAnnouncement(state: CallState): string {
  if (state.phase !== 'live' || state.reconnecting) return callStatus(state)
  if (state.minutesLeft !== null) return timeLeft(state.minutesLeft)
  return 'Lumpi is on the line.'
}

export const timeLeft = (minutes: number) => (minutes === 1 ? 'Less than a minute left.' : `About ${minutes} minutes left.`)

/** What the pet's speech bubble says during a call. Null means it is thinking. */
export function bubbleText({ phase, agent, turns }: CallState): string | null {
  if (phase === 'connecting') return "One second, I'm picking up…"
  if (agent === 'thinking') return null
  const last = turns.at(-1)
  if (agent === 'speaking') {
    // The user may talk over Lumpi, so its words aren't always the newest turn.
    const speech = turns.findLast((t) => t.who === 'lumpi')
    return speech ? currentPage(speech.text) : null
  }
  return last?.who === 'lumpi' ? currentPage(last.text) : "I'm listening."
}
