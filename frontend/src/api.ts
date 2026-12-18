import { computeTamagotchi } from './score'
import type { Connection, HealthPayload, Tamagotchi } from './types'

const CONNECTION_KEY = 'demoConnection'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const isUnauthorized = (err: unknown) => err instanceof ApiError && err.status === 401

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function getConnections(): Promise<Connection> {
  const raw = sessionStorage.getItem(CONNECTION_KEY)
  if (raw) {
    try {
      return JSON.parse(raw) as Connection
    } catch {
      /* fall through */
    }
  }
  return { provider: '', status: 'idle', last_fetched_at: null }
}

function saveConnection(conn: Connection) {
  sessionStorage.setItem(CONNECTION_KEY, JSON.stringify(conn))
}

/** Clear watch connection (back to the connect card). */
export async function disconnect(): Promise<void> {
  sessionStorage.removeItem(CONNECTION_KEY)
  cachedData = null
}

let cachedData: HealthPayload | null = null
let inflight: Promise<HealthPayload> | null = null

/** Fetch `/sampledata.json` once (same origin). Cached in memory for the session. */
export async function getData(): Promise<HealthPayload> {
  if (cachedData) return cachedData
  if (inflight) return inflight
  inflight = (async () => {
    let res: Response
    try {
      res = await fetch('/sampledata.json', { credentials: 'same-origin' })
    } catch {
      throw new ApiError(0, 'Could not reach the server. Check your connection and try again.')
    }
    if (!res.ok) {
      throw new ApiError(res.status, `Could not load health data (${res.status})`)
    }
    try {
      cachedData = (await res.json()) as HealthPayload
      return cachedData
    } catch {
      throw new ApiError(0, 'Health data was not valid JSON.')
    } finally {
      inflight = null
    }
  })()
  return inflight
}

/** Full sample dataset (7 days — no range toggle). */
export async function getHealth(): Promise<HealthPayload> {
  return getData()
}

export async function getTamagotchi(): Promise<Tamagotchi> {
  return computeTamagotchi(await getData())
}

/**
 * Real provider APIs are not wired yet. Garmin, Apple Health, COROS and any
 * later source all reject here so the card can show the same inline error.
 */
export async function connectProvider(_providerId: string): Promise<Connection> {
  throw new ApiError(400, 'Real API is not yet implemented')
}

/**
 * Demo path: unlocks the bundled sample data and behaves as if a watch were
 * connected. No key is collected or sent anywhere.
 */
export async function connectDemo(): Promise<Connection> {
  await wait(2000)
  const data = await getData()
  const dataUntil = data.today.data_until ?? data.generated_at ?? null
  const conn: Connection = {
    provider: 'demo',
    status: 'connected',
    last_fetched_at: dataUntil,
  }
  saveConnection(conn)
  return conn
}
