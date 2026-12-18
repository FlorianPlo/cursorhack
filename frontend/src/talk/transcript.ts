export interface Turn {
  id: string
  who: 'user' | 'lumpi'
  text: string
  final: boolean
  /** The newest text stream that wrote to this turn. */
  stream: number
}

export interface TranscriptChunk {
  /** `lk.segment_id`: one turn, possibly sent over several streams. */
  segment: string
  who: Turn['who']
  /** Counts up with every stream that opens. */
  stream: number
  text: string
}

const MAX_TURNS = 20
const MAX_TURN_CHARS = 4000

/**
 * Adds a chunk to the transcript.
 *
 * livekit-agents sends what the user says as a new stream per guess, each with the whole text so
 * far under the same segment id, so a newer stream replaces the turn. What the agent says is one
 * stream of deltas, so chunks within a stream append. A chunk that repeats everything so far is
 * cumulative and replaces too.
 */
export function addChunk(turns: Turn[], chunk: TranscriptChunk): Turn[] {
  const index = turns.findIndex((t) => t.id === chunk.segment)
  if (index === -1) {
    if (!chunk.text.trim()) return turns
    const turn: Turn = { id: chunk.segment, who: chunk.who, text: chunk.text.trimStart(), final: false, stream: chunk.stream }
    return [...turns, turn].slice(-MAX_TURNS)
  }

  const turn = turns[index]
  if (chunk.stream < turn.stream || !chunk.text) return turns
  const isCumulative = chunk.text.length > turn.text.length && chunk.text.startsWith(turn.text)
  const replaces = chunk.stream > turn.stream || isCumulative
  const text = (replaces ? chunk.text : turn.text + chunk.text).slice(0, MAX_TURN_CHARS)
  return turns.with(index, { ...turn, text, stream: chunk.stream })
}

export function finishTurn(turns: Turn[], segment: string): Turn[] {
  return turns.map((t) => (t.id === segment ? { ...t, final: true } : t))
}

/**
 * The part of a speech that fits in the bubble: text fills a page word by word, then starts a new
 * one. Pages never reflow while text streams in, so the bubble doesn't jitter.
 */
export function currentPage(text: string, max = 110): string {
  let page = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const sentenceDone = page.length > max / 2 && /[.!?]$/.test(page)
    if (page && (sentenceDone || page.length + 1 + word.length > max)) page = word
    else page = page ? `${page} ${word}` : word
  }
  return page
}
