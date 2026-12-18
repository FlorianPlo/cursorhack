// Lumpi, the pet. No dependencies, no DOM needed except for evolve().
//   drawLumpi({ stage: 0..3, mood, growth: 0..1 }) -> SVG string
//     face: draws another mood's face on the same body, like a sleeping Lumpi that answers a call
//   grow(days, score?) -> one entry per day: { score, gained, points, stage, growth, mood }
//   The dashboard passes its own scorer (score.ts); without one, scoreDay below is used.
// Points only ever go up, so Lumpi never de-evolves. Bad days show in the mood.

export const STAGES = [
  { name: 'Lump', from: 0 },
  { name: 'Lumpi', from: 200 },
  { name: 'Lumpador', from: 380 },
  { name: 'Lumperator', from: 900 },
]
export const MOODS = ['happy', 'okay', 'tired', 'sick', 'asleep']

// ---------- health -> points ----------

const WEIGHTS = { sleep: 35, activity: 25, heart: 20, stress: 15, hrv: 5 } // SPECS.md §9
const pct = (v, worst, best) => Math.max(0, Math.min(1, (v - worst) / (best - worst)))

export function scoreDay(d, bestRestingHr) {
  const parts = {
    sleep: d.sleep_hours == null ? null : pct(d.sleep_hours, 3, 8),
    activity: d.steps == null || !d.step_goal ? null : pct(d.steps, 0, d.step_goal),
    heart: d.resting_hr == null ? null : pct(d.resting_hr, bestRestingHr + 10, bestRestingHr),
    stress: d.stress_avg == null ? null : pct(d.stress_avg, 60, 25),
    hrv: d.hrv == null ? null : pct(d.hrv, 30, 55),
  }
  let sum = 0, weight = 0 // a missing metric hands its weight to the others
  for (const k in parts) if (parts[k] != null) { sum += parts[k] * WEIGHTS[k]; weight += WEIGHTS[k] }
  return weight ? Math.round(sum / weight * 100) : 0
}

export const moodFor = score => score >= 85 ? 'happy' : score >= 70 ? 'okay' : score >= 50 ? 'tired' : 'sick'

export function stageFor(points) {
  const stage = STAGES.findLastIndex(s => points >= s.from)
  const next = STAGES[stage + 1]
  return { stage, growth: next ? (points - STAGES[stage].from) / (next.from - STAGES[stage].from) : 1 }
}

export function grow(days, scoreOf) {
  const best = Math.min(...days.map(d => d.resting_hr).filter(v => v != null))
  let points = 0
  return days.map(d => {
    const score = scoreOf ? scoreOf(d) : scoreDay(d, best)
    points += score
    return { date: d.date, score, gained: score, points, mood: moodFor(score), ...stageFor(points) }
  })
}

// ---------- drawing ----------
// .lp-ring (signal around the antenna) and .lp-talk (open mouth) are hidden. The page shows them during a call.
// Same look as the dashboard pet (frontend/src/components/Pet.tsx): no outlines, one body
// colour per mood, ink face, antenna. Form one is that pet, only smaller. Same 200x200 box.

export const INK = '#0E1116'
export const COLORS = { happy: '#C8F25A', okay: '#9BD88A', tired: '#A9B98A', sick: '#8FA39A', asleep: '#A7A3D9' }
const PINK = '#FF9EC4'

const mix = (a, b, t) => '#' + [1, 3, 5].map(i =>
  Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')
const shape = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`
const line = (d, color, w = 4) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const oval = (x, y, rx, ry, fill, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`
const g = (cls, ...kids) => `<g class="${cls}">${kids.join('')}</g>`
const both = draw => draw(-1) + draw(1) // left and right, as a sign
const shine = (x, y, s = 1) => oval(x, y, 15 * s, 8 * s, '#fff', `opacity=".28" transform="rotate(-28 ${x} ${y})"`)
const heart = (x, y, fill) => shape(`M${x} ${y + 12}C${x - 21} ${y - 2} ${x - 12} ${y - 16} ${x} ${y - 6}C${x + 12} ${y - 16} ${x + 21} ${y - 2} ${x} ${y + 12}Z`, fill)

// A stalk with a bulb. Hangs to the side when Lumpi is run down.
const antenna = (x, y, dx, dy, r, color, mood) => {
  const limp = mood === 'tired' || mood === 'sick'
  const ex = limp ? x + (dx < 0 ? -1 : 1) * (Math.abs(dx) + 16) : x + dx, ey = limp ? y + dy * .5 : y + dy
  return line(`M${x} ${y}C${x} ${y + dy * .55} ${(x + ex) / 2} ${limp ? y + dy : ey + 4} ${ex} ${ey}`, color, 5) + oval(ex, ey, r, r, color) +
    `<circle class="lp-ring" cx="${ex}" cy="${ey}" r="${r + 6}" fill="none" stroke="${color}" stroke-width="3" display="none"/>`.repeat(2)
}

const brow = (x, y, dir) => line(`M${x - 10} ${y - dir * 4}L${x + 10} ${y + dir * 4}`, INK, 4.5)

function face(mood, y, stern) {
  const X = [74, 126]
  const eyes = {
    happy: () => X.map(x => oval(x, y, 12, 12, INK) + oval(x + 4, y - 5, 4.5, 4.5, '#fff') + oval(x - 4, y + 4, 1.8, 1.8, '#fff')),
    okay: () => X.map((x, i) => oval(x, y + 2, 8.5, 8.5, INK) + oval(x + 3, y - 1.5, 3, 3, '#fff') + (stern ? brow(x, y - 13, i ? -1 : 1) : '')),
    tired: () => X.map(x => shape(`M${x - 9} ${y + 2}A9 9 0 0 0 ${x + 9} ${y + 2}Z`, INK) + line(`M${x - 11} ${y + 1}L${x + 11} ${y + 1}`, INK, 3.5)),
    sick: () => X.map((x, i) => oval(x, y + 4, 5, 5, INK) + brow(x, y - 13, i ? .7 : -.7)),
    asleep: () => X.map(x => line(`M${x - 10} ${y}Q${x} ${y + 10} ${x + 10} ${y}`, INK)),
  }[mood]().join('')
  const mouth = {
    happy: () => shape(`M78 ${y + 24}Q100 ${y + 52} 122 ${y + 24}Z`, INK, `stroke="${INK}" stroke-width="3" stroke-linejoin="round"`) + shape(`M90 ${y + 37}Q100 ${y + 45} 110 ${y + 37}Q100 ${y + 32} 90 ${y + 37}Z`, '#FF8FB8'),
    okay: () => line(`M89 ${y + 28}Q100 ${y + 38} 111 ${y + 28}`, INK),
    tired: () => line(`M89 ${y + 32}L111 ${y + 32}`, INK),
    sick: () => line(`M82 ${y + 34}q4.5 -6 9 0t9 0t9 0t9 0`, INK, 3.5),
    asleep: () => oval(100, y + 33, 5, 6, INK),
  }[mood]()
  const cheeks = mood === 'happy' ? both(d => oval(100 + d * 46, y + 22, 10, 6, PINK, 'opacity=".85"')) : ''
  const plaster = mood !== 'sick' ? '' : [32, -32].map(a => `<rect x="114" y="${y - 45}" width="44" height="14" rx="5" fill="#F3E3C3" transform="rotate(${a} 136 ${y - 38})"/>`).join('') +
    `<rect x="130" y="${y - 44}" width="12" height="12" rx="2" fill="#E6CFA4"/>`
  return cheeks + g('lp-eyes', eyes) + g('lp-mouth', mouth) + oval(100, y + 33, 14, 13, INK, 'class="lp-talk" display="none"') + plaster
}

const BLOB = 'M100 52C152 52 174 86 174 120C174 154 142 174 100 174C58 174 26 154 26 120C26 86 48 52 100 52Z'

// c = body, d = its darker shade for limbs, l = its lighter shade for the belly
const FORMS = [
  { scale: .54, z: [142, 112], draw: (m, c) => [
    antenna(100, 56, 5, -35, 7, c, m), shape(BLOB, c), shine(66, 80), face(m, 108),
  ] },
  { scale: .7, z: [146, 76], draw: (m, c, d) => [
    both(s => oval(100 + s * 30, 173, 19, 10, d)),
    g('lp-arms', both(s => oval(100 + s * 74, 132, 11, 20, d, `transform="rotate(${s * -38} ${100 + s * 74} 132)"`))),
    antenna(90, 58, -14, -24, 6, c, m), antenna(104, 56, 8, -40, 8.5, c, m),
    shape(BLOB, c), shine(66, 80), face(m, 108),
  ] },
  { scale: .82, z: [156, 46], draw: (m, c, d, l) => [
    g('lp-tail', line('M150 160C180 166 194 150 188 128', d, 11), oval(188, 124, 10, 10, d)),
    both(s => oval(100 + s * 34, 176, 24, 11, d)),
    antenna(78, 44, -20, -32, 9, c, m), antenna(122, 44, 20, -32, 9, c, m),
    shape('M100 32C142 32 160 60 160 90C160 108 170 122 168 142C166 168 138 178 100 178C62 178 34 168 32 142C30 122 40 108 40 90C40 60 58 32 100 32Z', c),
    oval(100, 152, 36, 20, l),
    g('lp-arms', both(s => shape(`M${100 + s * 54} 107C${100 + s * 76} 94 ${100 + s * 98} 120 ${100 + s * 94} 142C${100 + s * 91} 159 ${100 + s * 66} 157 ${100 + s * 66} 141C${100 + s * 66} 128 ${100 + s * 42} 116 ${100 + s * 54} 107Z`, d))),
    shine(66, 56), face(m, 84, true),
  ] },
  { scale: .93, z: [170, 30], draw: (m, c, d, l) => [
    g('lp-tail', line('M160 164C204 172 224 148 214 112', d, 15), oval(214, 106, 14, 14, d)),
    // ruff behind the head
    [[40, 84], [34, 58], [50, 34], [76, 18], [100, 13], [124, 18], [150, 34], [166, 58], [160, 84]].map(([x, y]) => oval(x, y, 17, 17, d)).join(''),
    both(s => oval(100 + s * 42, 176, 32, 13, d)),
    antenna(76, 26, -24, -38, 10, c, m), antenna(124, 26, 24, -38, 10, c, m), antenna(100, 20, 0.1, -42, 12, c, m),
    shape('M100 18C140 18 158 42 160 74C186 78 196 104 188 130C182 164 150 180 100 180C50 180 18 164 12 130C4 104 14 78 40 74C42 42 60 18 100 18Z', c),
    shape('M100 122C130 122 146 134 144 152C142 168 124 174 100 174C76 174 58 168 56 152C54 134 70 122 100 122Z', l), heart(100, 149, PINK),
    g('lp-arms', both(s => shape(`M${100 + s * 74} 92C${100 + s * 100} 78 ${100 + s * 127} 116 ${100 + s * 120} 148C${100 + s * 114} 176 ${100 + s * 74} 174 ${100 + s * 74} 146C${100 + s * 74} 130 ${100 + s * 56} 104 ${100 + s * 74} 92Z`, d) +
      line(`M${100 + s * 103} 151L${100 + s * 104} 159M${100 + s * 91} 151L${100 + s * 90} 159`, c, 4))),
    shine(66, 42), face(m, 70, true),
  ] },
]

const STYLE = `
.lp{overflow:visible;display:block}
.lp g{transform-box:fill-box}
.lp-all{transform-origin:50% 100%;animation:lp-bob 3s ease-in-out infinite}
.lp-shadow{transform-box:fill-box;transform-origin:center;animation:lp-shadow 3s ease-in-out infinite}
.lp-eyes{transform-origin:50% 50%;animation:lp-blink 4.7s infinite}
.lp-tail{transform-origin:0 100%;animation:lp-wag 1.6s ease-in-out infinite}
.lp-happy .lp-all{animation:lp-hop .7s cubic-bezier(.3,0,.5,1) infinite}
.lp-happy .lp-shadow{animation-duration:.7s}
.lp-happy .lp-tail{animation-duration:.35s}
.lp-tired .lp-all,.lp-sick .lp-all,.lp-tired .lp-shadow,.lp-sick .lp-shadow{animation-duration:4.6s}
.lp-tired .lp-tail,.lp-sick .lp-tail,.lp-asleep .lp-tail{animation:none;transform:rotate(16deg)}
.lp-asleep .lp-all{animation:lp-breathe 4s ease-in-out infinite}
.lp-asleep .lp-shadow,.lp-asleep .lp-eyes{animation:none}
.lp-z{animation:lp-z 3s linear infinite}.lp-z+.lp-z{animation-delay:-1.5s}
.lp-drop{animation:lp-drop 2.6s ease-in infinite}
.lp-flat [fill]:not([fill=none]){fill:var(--lp-flat,#fff)!important}
.lp-flat [stroke]{stroke:var(--lp-flat,#fff)!important}
.lp-flat [opacity]{opacity:1}
.lp-still *{animation:none!important}
@keyframes lp-bob{50%{transform:translateY(-6px)}}
@keyframes lp-shadow{50%{transform:scale(.88)}}
@keyframes lp-breathe{50%{transform:scale(1.025,.965)}}
@keyframes lp-hop{0%,100%{transform:scale(1.05,.94)}45%{transform:translateY(-14px) scale(.98,1.03)}}
@keyframes lp-blink{0%,94%,100%{transform:none}97%{transform:scaleY(.1)}}
@keyframes lp-wag{50%{transform:rotate(-9deg)}}
@keyframes lp-z{0%{transform:translate(-4px,8px) scale(.6);opacity:0}20%,70%{opacity:1}100%{transform:translate(8px,-14px);opacity:0}}
@keyframes lp-drop{0%,30%{transform:none;opacity:1}90%{transform:translateY(16px);opacity:1}100%{transform:translateY(16px);opacity:0}}
@media(prefers-reduced-motion:reduce){.lp *{animation:none!important}}`

export function drawLumpi({ stage = 0, mood = 'okay', growth = .5, flat = false, still = false, label, face = mood } = {}) {
  const c = COLORS[mood], form = FORMS[stage], [zx, zy] = form.z
  // growth scales from the feet, so Lumpi gets bigger between evolutions too
  const size = form.scale * (.95 + .1 * Math.max(0, Math.min(1, growth)))
  const z = (x, y, w) => g('lp-z', line(`M${x} ${y}h${w}l${-w} ${w}h${w}`, COLORS.asleep, 3.5))
  const marks = flat ? '' : face === 'asleep' ? z(zx, zy, 10) + z(zx + 16, zy - 18, 13)
    : face === 'sick' ? g('lp-drop', shape(`M${190 - zx} ${zy + 6}c0 0 -10 14 -10 20a10 10 0 0 0 20 0c0 -6 -10 -20 -10 -20Z`, '#8FD3FF')) : ''
  return `<svg class="lp lp-${mood}${flat ? ' lp-flat' : ''}${still ? ' lp-still' : ''}" viewBox="0 0 200 200" role="img" aria-label="${label ?? `${STAGES[stage].name}, ${mood}`}" xmlns="http://www.w3.org/2000/svg"><style>${STYLE}</style>` +
    (flat ? '' : `<ellipse class="lp-shadow" cx="100" cy="188" rx="${(form.scale * 84).toFixed(1)}" ry="7" fill="#000" opacity=".35"/>`) +
    `<g transform="translate(100 184) scale(${size.toFixed(3)}) translate(-100 -184)">${g('lp-all', ...form.draw(face, c, mix(c, INK, .24), mix(c, '#FFFFFF', .42)))}</g>${marks}</svg>`
}

// ---------- evolution ----------

const running = new WeakMap()
const wait = ms => new Promise(r => setTimeout(r, ms))

// Draws `to` into el. If the form changed, flickers between both outlines first.
// Resolves to true when it really evolved, false if it only redrew or was interrupted.
export async function evolve(el, from, to) {
  const run = Symbol()
  running.set(el, run)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (from && from.stage !== to.stage && !calm) {
    for (let i = 0, ms = 340; i < 13; i++, ms *= .82) {
      el.innerHTML = drawLumpi({ ...(i % 2 ? to : from), flat: true, still: true })
      await wait(Math.max(ms, 55))
      if (running.get(el) !== run) return false
    }
  }
  el.innerHTML = drawLumpi(to)
  return !!from && from.stage !== to.stage
}
