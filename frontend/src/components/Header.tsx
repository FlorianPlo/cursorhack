import { useEffect, useRef, useState } from 'react'
import { clockTime } from '../format'
import type { Connection, Range } from '../types'

interface HeaderProps {
  connection: Connection | null
  range: Range
  onRangeChange: (r: Range) => void
  showRange: boolean
  sections: { id: string; label: string }[]
  onDisconnect?: () => void
}

function Brand() {
  return (
    <a className="brand" href="#top">
      <svg viewBox="0 0 64 64" width="28" height="28" aria-hidden="true">
        <path d="M32 14 L32 6" stroke="#C8F25A" strokeWidth="3" strokeLinecap="round" />
        <circle cx="32" cy="5" r="3.5" fill="#C8F25A" />
        <ellipse cx="32" cy="38" rx="26" ry="23" fill="#C8F25A" />
        <circle cx="23" cy="35" r="4.5" fill="#0E1116" />
        <circle cx="41" cy="35" r="4.5" fill="#0E1116" />
        <path d="M24 45 Q32 52 40 45" stroke="#0E1116" strokeWidth="3" fill="none" strokeLinecap="round" />
      </svg>
      <span>cursorhack</span>
    </a>
  )
}

function RangeToggle({ range, onChange }: { range: Range; onChange: (r: Range) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Date range">
      {(['7d', '30d'] as const).map((r) => (
        <button key={r} type="button" aria-pressed={range === r} onClick={() => onChange(r)}>
          {r}
        </button>
      ))}
    </div>
  )
}

export function Header({ connection, range, onRangeChange, showRange, sections, onDisconnect }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const dataUntil = connection?.status === 'connected' ? clockTime(connection.last_fetched_at) : null
  const showDisconnect = connection?.status === 'connected' && onDisconnect

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [menuOpen])

  return (
    <header className="header">
      <div className="header__inner">
        <div className="header__left">
          <Brand />
          {connection?.status === 'connected' && (
            <span className="badge">
              <span className="badge__dot" aria-hidden="true" />
              Source: Garmin{dataUntil ? ` · data until ${dataUntil}` : ''}
            </span>
          )}
        </div>

        <div className="header__right">
          {showRange && <RangeToggle range={range} onChange={onRangeChange} />}
          {showDisconnect && (
            <button className="btn btn--ghost header__logout" type="button" onClick={onDisconnect}>
              Disconnect
            </button>
          )}

          <div className="menu" ref={menuRef}>
            <button
              className="menu__toggle"
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span className={`burger ${menuOpen ? 'burger--open' : ''}`} aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </button>
            {menuOpen && (
              <nav className="menu__panel" id="mobile-menu" aria-label="Sections">
                <ul>
                  {sections.map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`} onClick={() => setMenuOpen(false)}>
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ul>
                {showDisconnect && (
                  <button
                    className="btn btn--ghost menu__logout"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onDisconnect()
                    }}
                  >
                    Disconnect
                  </button>
                )}
              </nav>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
