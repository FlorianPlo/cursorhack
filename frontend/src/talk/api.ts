import type { Deal } from '../deals'
import { getPerson } from '../person'

export interface TalkSession {
  server_url: string
  participant_token: string
  max_minutes: number
}

/** An error whose message is written for the user. */
export class TalkError extends Error {}

const FALLBACK_MESSAGE = "Lumpi couldn't pick up. Try again in a moment."

/** Any answer that isn't JSON (index.html from static hosting, a proxy's error page) reads as null. */
export async function requestJson(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal) {
  const ctrl = new AbortController()
  const abort = () => ctrl.abort()
  const timer = setTimeout(abort, timeoutMs)
  signal?.addEventListener('abort', abort)
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal })
    const body: unknown = await res.json().catch(() => null)
    return { ok: res.ok, body: typeof body === 'object' ? (body as Record<string, unknown> | null) : null }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/** The text the server wrote for the user, if there is one. */
export function serverMessage(body: Record<string, unknown> | null): string | null {
  const message = body?.message
  return typeof message === 'string' && message.trim() ? message : null
}

export async function getTalkAvailable(signal?: AbortSignal): Promise<boolean> {
  try {
    const { ok, body } = await requestJson('/api/talk/status', { cache: 'no-store' }, 8_000, signal)
    return ok && body?.available === true
  } catch {
    return false
  }
}

export async function createTalkSession(deals: Deal[], signal?: AbortSignal): Promise<TalkSession> {
  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deals, person: getPerson() }),
  }
  let answer: Awaited<ReturnType<typeof requestJson>>
  try {
    answer = await requestJson('/api/talk/session', init, 25_000, signal)
  } catch {
    throw new TalkError('No connection to Lumpi. Check your internet and try again.')
  }
  const { ok, body } = answer
  if (!ok || !body) throw new TalkError(serverMessage(body) ?? FALLBACK_MESSAGE)
  const { server_url, participant_token, max_minutes } = body
  if (typeof server_url !== 'string' || typeof participant_token !== 'string' || typeof max_minutes !== 'number') {
    throw new TalkError(FALLBACK_MESSAGE)
  }
  return { server_url, participant_token, max_minutes }
}
