import { useEffect, useRef } from 'react'
import type { AgentState } from '../talk/call'
import type { PetState } from '../types'
import { PET_LOOK } from './petLook'

const INK = '#0E1116'

const BODY = 'M100 52 C152 52 174 86 174 120 C174 154 142 174 100 174 C58 174 26 154 26 120 C26 86 48 52 100 52 Z'

function Antenna({ state, color }: { state: PetState | null; color: string }) {
  if (state === 'tired') {
    return (
      <g>
        <path d="M100 56 C100 38 112 30 126 36" stroke={color} strokeWidth="5" fill="none" strokeLinecap="round" />
        <circle cx="129" cy="40" r="7" fill={color} />
      </g>
    )
  }
  return (
    <g>
      <path d="M100 56 C100 44 102 34 104 26" stroke={color} strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="105" cy="21" r="7" fill={color} />
    </g>
  )
}

function Eyes({ state }: { state: PetState | null }) {
  const xs = [74, 126]
  switch (state) {
    case 'happy':
      return (
        <g>
          {xs.map((x) => (
            <g key={x}>
              <circle cx={x} cy={108} r={12} fill={INK} />
              <circle cx={x + 4} cy={103} r={4.5} fill="#fff" />
              <circle cx={x - 4} cy={112} r={1.8} fill="#fff" />
            </g>
          ))}
        </g>
      )
    case 'okay':
      return (
        <g>
          {xs.map((x) => (
            <g key={x}>
              <circle cx={x} cy={110} r={8.5} fill={INK} />
              <circle cx={x + 3} cy={106.5} r={3} fill="#fff" />
            </g>
          ))}
        </g>
      )
    case 'tired':
      return (
        <g>
          {xs.map((x) => (
            <g key={x}>
              <path d={`M${x - 9} 110 A9 9 0 0 0 ${x + 9} 110 Z`} fill={INK} />
              <path d={`M${x - 11} 109 L${x + 11} 109`} stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            </g>
          ))}
        </g>
      )
    case 'sick':
      return (
        <g>
          <path d="M62 97 L84 92" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M116 92 L138 97" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
          {xs.map((x) => (
            <circle key={x} cx={x} cy={112} r={5} fill={INK} />
          ))}
        </g>
      )
    case 'asleep':
    default:
      return (
        <g>
          {xs.map((x) => (
            <path
              key={x}
              d={`M${x - 10} 108 Q${x} 118 ${x + 10} 108`}
              stroke={INK}
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
          ))}
        </g>
      )
  }
}

function Mouth({ state }: { state: PetState | null }) {
  switch (state) {
    case 'happy':
      return (
        <g>
          <path d="M78 132 Q100 160 122 132 Z" fill={INK} strokeLinejoin="round" stroke={INK} strokeWidth="3" />
          <path d="M90 145 Q100 153 110 145 Q100 140 90 145 Z" fill="#FF8FB8" />
        </g>
      )
    case 'okay':
      return <path d="M89 136 Q100 146 111 136" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
    case 'tired':
      return <path d="M89 140 L111 140" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />
    case 'sick':
      return (
        <path
          d="M82 142 q4.5 -6 9 0 t9 0 t9 0 t9 0"
          stroke={INK}
          strokeWidth="3.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )
    case 'asleep':
      return <ellipse cx="100" cy="141" rx="5" ry="6" fill={INK} />
    default:
      return <path d="M92 140 L108 140" stroke={INK} strokeWidth="3.5" strokeLinecap="round" opacity="0.6" />
  }
}

/** Opens and closes with how loud Lumpi is. Written straight to the DOM: this runs every frame. */
function TalkingMouth({ level }: { level?: () => number | null }) {
  const mouth = useRef<SVGEllipseElement>(null)

  useEffect(() => {
    // Without motion the mouth stays half open, as the stylesheet has it.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let open = 0.4
    let frame = requestAnimationFrame(function tick(now) {
      const target = level?.() ?? 0.35 + 0.35 * Math.sin(now / 70) * Math.sin(now / 190)
      open += (target - open) * (target > open ? 0.5 : 0.25)
      const scaleY = 0.14 + 0.86 * open
      mouth.current!.style.transform = `scale(${1.1 - 0.2 * open}, ${scaleY})`
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [level])

  return <ellipse ref={mouth} className="pet__talking-mouth" cx="100" cy="141" rx="14" ry="13" fill={INK} />
}

/** What the pet does while a call is on. */
const ACTIVITY_LABEL: Record<AgentState, string> = {
  listening: 'Lumpi is listening to you',
  thinking: 'Lumpi is thinking',
  speaking: 'Lumpi is talking',
}

interface PetProps {
  /** `null` renders the dormant pet shown before any data exists. */
  state: PetState | null
  size?: number
  /** Override body colour (e.g. squad leaderboard). */
  bodyColor?: string
  /** Skip idle animation (tiny list pets). */
  still?: boolean
  /** Set during a call. Added on top of the mood, which stays the base look. */
  activity?: AgentState
  /** How loud the pet is right now, 0 to 1, or null when unknown. */
  level?: () => number | null
  /** The pet hops whenever this changes to something new. */
  hopKey?: string | null
}

export function Pet({ state, size = 220, bodyColor, still = false, activity, level, hopKey }: PetProps) {
  const color = bodyColor ?? (state ? PET_LOOK[state].color : '#3A414D')
  const mood = state ? `Your pet looks ${PET_LOOK[state].label.toLowerCase()}` : 'Your pet is waiting for data'
  const title = activity ? ACTIVITY_LABEL[activity] : mood
  // A sleeping pet opens its eyes for a call, but only halfway.
  const face = activity && state === 'asleep' ? 'tired' : state
  const look = face ?? 'okay'

  const body = useRef<SVGGElement>(null)
  useEffect(() => {
    if (!hopKey || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    body.current!.animate(
      [
        { translate: '0 0', scale: '1 1', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        { translate: '0 -26px', scale: '0.97 1.04', offset: 0.4, easing: 'cubic-bezier(0.55, 0, 0.85, 0.4)' },
        { translate: '0 0', scale: '1.06 0.94', offset: 0.75, easing: 'ease-out' },
        { translate: '0 0', scale: '1 1' },
      ],
      { duration: 620, iterations: 2 },
    )
  }, [hopKey])

  return (
    <svg
      className={`pet pet--${state ?? 'dormant'}${still ? ' pet--still' : ''}${activity ? ` pet--${activity}` : ''}`}
      viewBox="0 0 200 200"
      width={size}
      height={size}
      role="img"
      aria-label={title}
    >
      <ellipse className="pet__shadow" cx="100" cy="186" rx="56" ry="7" fill="#000" opacity="0.35" />
      <g className="pet__bob" ref={body}>
        {activity === 'listening' && (
          <g className="pet__signal" stroke={color} transform={`translate(${face === 'tired' ? '129 40' : '105 21'})`}>
            <circle r="13" />
            <circle r="13" />
          </g>
        )}
        <Antenna state={face} color={color} />
        <path d={BODY} fill={color} />
        <ellipse cx="66" cy="80" rx="15" ry="8" fill="#fff" opacity="0.28" transform="rotate(-28 66 80)" />

        {state === 'happy' && (
          <g fill="#FF9EC4" opacity="0.85">
            <ellipse cx="52" cy="130" rx="11" ry="6.5" />
            <ellipse cx="148" cy="130" rx="11" ry="6.5" />
          </g>
        )}

        <g className="pet__eyes">
          <Eyes state={look} />
        </g>
        {activity === 'speaking' ? <TalkingMouth level={level} /> : <Mouth state={look} />}

        {state === 'sick' && (
          <g>
            <g transform="rotate(32 138 70)">
              <rect x="116" y="63" width="44" height="14" rx="5" fill="#F3E3C3" />
            </g>
            <g transform="rotate(-32 138 70)">
              <rect x="116" y="63" width="44" height="14" rx="5" fill="#F3E3C3" />
            </g>
            <rect x="132" y="64" width="12" height="12" rx="2" fill="#E6CFA4" />
            <path className="pet__sweat" d="M44 84 C44 84 34 98 34 104 A10 10 0 0 0 54 104 C54 98 44 84 44 84 Z" fill="#8FD3FF" />
          </g>
        )}
      </g>

      {face === 'asleep' && (
        <g className="pet__zz" fill="#A7A3D9" fontFamily="Space Grotesk, sans-serif" fontWeight="700">
          <text className="pet__z pet__z--1" x="146" y="48" fontSize="22">
            z
          </text>
          <text className="pet__z pet__z--2" x="166" y="26" fontSize="16">
            z
          </text>
        </g>
      )}
    </svg>
  )
}
