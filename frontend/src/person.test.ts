import { beforeEach, describe, expect, it, vi } from 'vitest'

const ID = 'owner_0123456789abcdef'

function browser(hash = '', blocked = false) {
  const items = new Map<string, string>()
  const guard = () => {
    if (blocked) throw new Error('blocked')
  }
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (guard(), items.get(k) ?? null),
    setItem: (k: string, v: string) => (guard(), void items.set(k, v)),
  })
  vi.stubGlobal('location', { hash, pathname: '/', search: '?a=1' })
  const replaceState = vi.fn()
  vi.stubGlobal('history', { state: null, replaceState })
  return { items, replaceState }
}

/** A fresh page load. */
const load = () => (vi.resetModules(), import('./person'))

beforeEach(() => void vi.unstubAllGlobals())

describe('person id', () => {
  it('makes a 128-bit id once and keeps it', async () => {
    const { items } = browser()
    const id = (await load()).getPerson()
    expect(id).toMatch(/^[0-9a-f]{32}$/)
    expect(items.get('lumpiPerson')).toBe(id)
    expect((await load()).getPerson()).toBe(id)
  })

  it('takes a valid id from the link and clears the address bar', async () => {
    const { items, replaceState } = browser(`#me=${ID}`)
    const person = await load()
    expect(person.adoptPerson()).toBe(true)
    expect(person.getPerson()).toBe(ID)
    expect(items.get('lumpiPerson')).toBe(ID)
    expect(replaceState).toHaveBeenCalledWith(null, '', '/?a=1')
  })

  it.each(['#me=short', '#me=', `#me=${ID}%20x`, '#sleep'])('ignores %s', async (hash) => {
    const { replaceState } = browser(hash)
    expect((await load()).adoptPerson()).toBe(false)
    expect(replaceState).not.toHaveBeenCalled()
  })

  it('keeps one id for the visit when storage is blocked', async () => {
    browser('', true)
    const { getPerson } = await load()
    expect(getPerson()).toBe(getPerson())
  })
})
