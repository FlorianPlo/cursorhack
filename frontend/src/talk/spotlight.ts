import type { FocusSection } from './events'

let current: Animation | null = null

/** Brings a card into view and lights it up for a moment. Keyboard focus stays where it is. */
export function spotlight(section: FocusSection) {
  const card = document.getElementById(section)
  if (!card) return

  const { top, bottom } = card.getBoundingClientRect()
  const headerBottom = document.querySelector('.header')?.getBoundingClientRect().bottom ?? 0
  if (top < headerBottom || bottom > window.innerHeight) {
    // Smooth or instant is decided by `scroll-behavior` in index.css, which respects reduced motion.
    card.scrollIntoView({ block: 'center' })
  }

  current?.cancel()
  const off = { outline: '2px solid transparent', outlineOffset: '2px' }
  const on = { outline: '2px solid #c8f25a', outlineOffset: '2px' }
  current = card.animate([off, { ...on, offset: 0.12 }, { ...on, offset: 0.75 }, off], { duration: 2800, easing: 'ease-out' })
}
