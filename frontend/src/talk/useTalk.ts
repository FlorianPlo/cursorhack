import { useEffect, useState, useSyncExternalStore } from 'react'
import { createTalkSession } from './api'
import { createCall, type Call, type CallDeps, type CallHandlers } from './call'

const deps: CallDeps = { loadLiveKit: () => import('./livekit'), createSession: createTalkSession }

/** Owns the voice call for as long as the component is mounted. Read the call's state with `useCallState`. */
export function useTalk(handlers: CallHandlers): Call {
  const [call] = useState(() => createCall(deps))
  useEffect(() => call.setHandlers(handlers))
  useEffect(() => () => call.reset(), [call])
  return call
}

export const useCallState = (call: Call) => useSyncExternalStore(call.subscribe, call.getState)
