import { describe, expect, it } from 'vitest'
import { parseLumpiEvent } from './events'
import { addChunk, currentPage, finishTurn, type Turn, type TranscriptChunk } from './transcript'

const play = (chunks: TranscriptChunk[]) => chunks.reduce<Turn[]>(addChunk, [])
const read = (turns: Turn[]) => turns.map((t) => `${t.who}: ${t.text}`)

describe('transcript', () => {
  it('appends deltas within one stream', () => {
    const turns = play(['You', ' slept', ' 4.1', ' hours.'].map((text) => ({ segment: 'A', who: 'lumpi', stream: 1, text })))
    expect(read(turns)).toEqual(['lumpi: You slept 4.1 hours.'])
  })

  it('replaces the text when a newer stream resends the segment', () => {
    const turns = play([
      { segment: 'U', who: 'user', stream: 1, text: 'why am I' },
      { segment: 'U', who: 'user', stream: 2, text: 'why am I so tie' },
      { segment: 'U', who: 'user', stream: 3, text: 'Why am I so tired?' },
      { segment: 'U', who: 'user', stream: 2, text: ' (late)' },
    ])
    expect(read(turns)).toEqual(['user: Why am I so tired?'])
  })

  it('also takes cumulative text within one stream', () => {
    const turns = play(['I think', 'I think so', 'I think so too'].map((text) => ({ segment: 'A', who: 'lumpi', stream: 1, text })))
    expect(read(turns)).toEqual(['lumpi: I think so too'])
  })

  it('keeps turns apart when both talk at once', () => {
    const turns = play([
      { segment: 'A', who: 'lumpi', stream: 1, text: 'How about' },
      { segment: 'U', who: 'user', stream: 2, text: 'too' },
      { segment: 'A', who: 'lumpi', stream: 1, text: ' 6,000 steps?' },
      { segment: 'U', who: 'user', stream: 3, text: 'too many' },
    ])
    expect(read(turns)).toEqual(['lumpi: How about 6,000 steps?', 'user: too many'])
    expect(finishTurn(turns, 'U').map((t) => t.final)).toEqual([false, true])
  })

  it('ignores blank segments', () => {
    expect(play([{ segment: 'A', who: 'lumpi', stream: 1, text: '  ' }])).toEqual([])
  })
})

describe('currentPage', () => {
  it('never reflows a page while text streams in', () => {
    const words = 'You slept four hours last night and your heart had to work for it. So here is my offer. Walk six thousand steps and Saturday morning is yours.'.split(' ')
    let last = ''
    for (let i = 1; i <= words.length; i++) {
      const page = currentPage(words.slice(0, i).join(' '), 60)
      expect(page.length).toBeLessThanOrEqual(60)
      expect(page === words[i - 1] || page === `${last} ${words[i - 1]}`).toBe(true)
      last = page
    }
  })
})

describe('parseLumpiEvent', () => {
  const deal = { id: 'a', metric: 'bedtime', target: '00:30', day: '2026-12-19', reward: 'A lazy Sunday', created_at: '2026-12-18T14:00:00Z' }

  it('accepts what the contract lists', () => {
    expect(parseLumpiEvent(JSON.stringify({ type: 'deal', deal }))).toEqual({ type: 'deal', deal })
    expect(parseLumpiEvent('{"type":"focus","section":"body-battery"}')).toEqual({ type: 'focus', section: 'body-battery' })
    expect(parseLumpiEvent('{"type":"error","code":"voice_unavailable"}')).toEqual({ type: 'error' })
    expect(parseLumpiEvent('{"type":"ended","reason":"time_limit"}')).toEqual({ type: 'ended', reason: 'time_limit' })
    expect(parseLumpiEvent('{"type":"ended","reason":"finished"}')).toEqual({ type: 'ended', reason: 'finished' })
  })

  it.each(['', 'null', '[]', '{"type":"focus","section":"root"}', '{"type":"deal","deal":{"id":"a"}}', '{"type":"ended","reason":"bored"}', '{"type":"plan","plan":{"id":"a"}}', '{"type":"reload"}'])('drops %s', (text) => {
    expect(parseLumpiEvent(text)).toBeNull()
  })
})
