// Who "you" are without a login: a random id this browser keeps (SPECS.md §12.1).
// Whoever has it can read that person's calls, so it never goes into a URL or a log.

const STORAGE_KEY = 'lumpiPerson'
const VALID = /^[A-Za-z0-9_-]{16,64}$/

let person: string | null = null

/** 128 random bits as hex. `randomUUID` is missing on plain http, `getRandomValues` is not. */
const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

function remember(id: string): string {
  person = id
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* Storage is full or blocked: the id still lives for this visit. */
  }
  return id
}

function stored(): string | null {
  try {
    const id = localStorage.getItem(STORAGE_KEY)
    return id && VALID.test(id) ? id : null
  } catch {
    return null
  }
}

/** Takes the id from a `#me=<id>` link and removes it from the address bar. Run before anything else reads the URL. */
export function adoptPerson(): boolean {
  const id = location.hash.match(/^#me=(.*)$/)?.[1]
  if (!id || !VALID.test(id)) return false
  history.replaceState(history.state, '', location.pathname + location.search)
  remember(id)
  return true
}

export const getPerson = (): string => person ?? remember(stored() ?? randomId())
