import { computeTamagotchi } from './score'
import type { Connection, HealthPayload, Range, Tamagotchi } from './types'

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
  return { provider: 'garmin', status: 'idle', last_fetched_at: null }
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

function sliceRange(data: HealthPayload, range: Range): HealthPayload {
  const n = range === '30d' ? 30 : 7
  return { ...data, days: data.days.slice(-n) }
}

/** Filter the cached sample data for the range toggle — no network refetch. */
export async function getHealth(range: Range): Promise<HealthPayload> {
  return sliceRange(await getData(), range)
}

export async function getTamagotchi(): Promise<Tamagotchi> {
  return computeTamagotchi(await getData())
}

export async function connectGarmin(apiKey: string): Promise<Connection> {
  if (apiKey.trim().length < 6) {
    throw new ApiError(400, "That key doesn't look right. Check it and try again.")
  }
  await wait(2000)
  const data = await getData()
  const dataUntil = data.today.data_until ?? data.generated_at ?? null
  const conn: Connection = {
    provider: 'garmin',
    status: 'connected',
    last_fetched_at: dataUntil,
  }
  saveConnection(conn)
  return conn
}
