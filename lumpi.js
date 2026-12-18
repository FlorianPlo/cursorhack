// Lumpi, the pet. No dependencies, no DOM needed except for evolve().
//   drawLumpi({ stage: 0..3, mood, growth: 0..1 }) -> SVG string
//   grow(days) -> one entry per day: { score, gained, points, stage, growth, mood }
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

export function grow(days) {
  const best = Math.min(...days.map(d => d.resting_hr).filter(v => v != null))
  let points = 0
  return days.map(d => {
    const score = scoreDay(d, best)
    points += score
    return { date: d.date, score, gained: score, points, mood: moodFor(score), ...stageFor(points) }
  })
}

// ---------- drawing ----------

export const INK = '#0E4547'
const C = { body: '#7FD8BE', dark: '#35AE95', coral: '#FF6B57', milk: '#FFF8E1' }
const SICK = { body: '#C3D6A4', dark: '#93AE7C', coral: '#E39A86', milk: '#FBF6DF' }

const p = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`
const flat = (d, fill) => p(d, fill, 'stroke="none"')
const g = (cls, ...kids) => `<g class="${cls}">${kids.join('')}</g>`
const heart = (x, y, s, fill) =>
  flat(`M${x} ${y + 15 * s}C${x - 26 * s} ${y - 2 * s} ${x - 15 * s} ${y - 20 * s} ${x} ${y - 7 * s}C${x + 15 * s} ${y - 20 * s} ${x + 26 * s} ${y - 2 * s} ${x} ${y + 15 * s}Z`, fill)

// x,y = between the eyes. gap = half eye distance. s = size. stern = how hard the stare is.
function face({ x, y, gap, s, stern }, mood, c) {
  const eye = side => {
    const ex = x + side * gap, w = 9 * s, h = 14 * s
    if (mood === 'happy') return p(`M${ex - w * 1.3} ${y + h * .4}Q${ex} ${y - h * 1.2} ${ex + w * 1.3} ${y + h * .4}`)
    if (mood === 'asleep') return p(`M${ex - w * 1.3} ${y}Q${ex} ${y + h} ${ex + w * 1.3} ${y}`)
    if (mood === 'sick') return p(`M${ex + side * w} ${y - w}L${ex - side * w * .9} ${y}L${ex + side * w} ${y + w}`)
    const cut = mood === 'tired' ? 0 : -h * .75 // lid height
    const tilt = mood === 'tired' ? -side * 4 * s : side * stern * 6 * s
    const open = flat(`M${ex - w} ${y + cut}L${ex + w} ${y + cut}L${ex + w} ${y + h * .3}C${ex + w} ${y + h * 1.25} ${ex - w} ${y + h * 1.25} ${ex - w} ${y + h * .3}Z`, INK)
    const glint = mood === 'okay' ? `<circle cx="${ex + 3 * s}" cy="${y - 1 * s}" r="${3.6 * s}" fill="#fff" stroke="none"/>` : ''
    const lid = stern || mood === 'tired'
      ? p(`M${ex - w * 1.5} ${y + cut + tilt}L${ex + w * 1.5} ${y + cut - tilt}`)
      : `<circle cx="${ex}" cy="${y + cut}" r="${w}" fill="${INK}" stroke="none"/>`
    return lid + open + glint
  }
  const ny = y + 17 * s, my = ny + 10 * s, m = 15 * s
  const nose = p(`M${x - 8 * s} ${ny - 4 * s}L${x + 8 * s} ${ny - 4 * s}L${x} ${ny + 4 * s}Z`, INK)
  const mouth = {
    happy: p(`M${x - m} ${my + 2}C${x - m * .7} ${my + 30 * s} ${x + m * .7} ${my + 30 * s} ${x + m} ${my + 2}Q${x} ${my + 8 * s} ${x - m} ${my + 2}Z`, c.coral),
    okay: p(`M${x - m * 1.2} ${my + 3 * s}Q${x - m * .6} ${my + 15 * s} ${x} ${my + 3 * s}Q${x + m * .6} ${my + 15 * s} ${x + m * 1.2} ${my + 3 * s}`),
    tired: p(`M${x - m * .8} ${my + 10 * s}L${x + m * .8} ${my + 8 * s}`),
    sick: p(`M${x - m * 1.2} ${my + 10 * s}q${m * .4} ${-9 * s} ${m * .8} 0t${m * .8} 0t${m * .8} 0`),
    asleep: p(`M${x - 5 * s} ${my + 9 * s}a${5 * s} ${5 * s} 0 1 0 ${10 * s} 0a${5 * s} ${5 * s} 0 1 0 ${-10 * s} 0Z`, c.coral),
  }[mood]
  return g('lp-face', g('lp-eyes', eye(-1), eye(1)), mouth, nose)
}

// Same three marks in every form: dark patch on one eye, coral tuft, and from form two a heart.
const FORMS = [
  (c, m) => [
    p('M150 378C142 396 150 404 164 403C178 402 182 392 180 380M222 380C220 394 226 404 240 403C254 402 258 392 252 378', c.body),
    g('lp-ears', p('M184 272C172 252 178 230 200 218C202 230 210 234 222 228C232 238 230 258 220 272Z', c.coral)),
    p('M124 360C108 312 140 262 196 260C254 258 292 304 280 358C272 394 136 398 124 360Z', c.body),
    flat('M143 318C142 292 160 279 178 284C196 291 198 322 184 337C168 347 146 342 143 318Z', c.dark),
    face({ x: 205, y: 317, gap: 36, s: 1.0, stern: 0 }, m, c),
  ],
  (c, m) => [
    g('lp-tail', p('M238 364C272 364 290 342 282 314C298 304 320 326 314 352C306 384 268 394 238 388Z', c.dark)),
    p('M158 290C138 326 138 368 148 390C156 406 186 405 191 388L194 378L208 378L211 388C216 405 246 406 254 390C264 368 262 326 242 290Z', c.body),
    flat('M170 300C164 338 176 362 200 362C224 362 236 338 230 300Z', c.milk), heart(200, 334, .75, c.coral),
    p('M156 310C132 318 118 338 124 352C132 364 150 356 160 340M244 310C268 318 282 338 276 352C268 364 250 356 240 340', c.body),
    p('M174 166C164 138 174 116 198 100C202 116 210 120 226 112C238 126 238 148 228 166Z', c.coral),
    p('M102 234C98 184 144 154 200 154C256 154 302 184 298 236C296 286 252 306 200 306C148 306 106 284 102 234Z', c.body),
    flat('M126 226C124 194 146 178 168 184C190 192 192 232 176 250C156 264 128 256 126 226Z', c.dark),
    g('lp-ears', p('M146 170C110 148 70 176 60 222C54 256 72 276 90 266C112 252 116 212 146 190', c.dark),
      p('M252 170C268 138 302 122 330 134C340 158 336 180 322 196C316 178 296 180 276 190', c.dark)),
    face({ x: 204, y: 226, gap: 48, s: 1.3, stern: 0 }, m, c),
  ],
  (c, m) => [
    g('lp-tail', p('M240 344C296 350 322 318 310 284C298 250 320 222 350 226C344 240 352 250 364 254C386 310 348 394 250 384Z', c.body),
      p('M313 262C304 236 324 212 360 208C354 226 364 238 378 244C376 258 372 268 366 276C348 256 330 254 313 262Z', c.coral)),
    p('M150 232C128 262 130 300 142 322C126 346 120 372 122 390C128 408 178 408 184 390L192 358L208 358L216 390C222 408 272 408 278 390C280 372 274 346 258 322C270 300 272 262 250 232Z', c.body),
    flat('M164 240C158 292 174 320 200 320C226 320 242 292 236 240Z', c.milk), heart(200, 282, 1, c.coral),
    p('M146 252C108 258 76 290 78 324C80 350 118 354 128 332C130 314 140 304 152 298M254 252C292 258 324 290 322 324C320 350 282 354 272 332C270 314 260 304 248 298', c.body),
    p('M96 338L99 328M304 338L301 328M144 400L145 390M163 401L163 391M237 401L237 391M256 400L255 390'),
    g('lp-ears', p('M126 134C98 98 88 52 102 18C142 32 168 66 174 108Z', c.dark), p('M274 134C302 98 312 52 298 18C258 32 232 66 226 108Z', c.dark),
      flat('M126 100C114 78 110 60 113 42C134 56 148 76 154 98Z', c.coral), flat('M274 100C286 78 290 60 287 42C266 56 252 76 246 98Z', c.coral)),
    p('M108 176C104 126 146 96 200 96C254 96 296 126 292 176L314 196L290 204L298 228L264 226C246 242 224 246 200 246C176 246 154 242 136 226L102 228L110 204L86 196Z', c.body),
    flat('M130 168C128 138 148 122 170 128C192 136 194 176 178 194C158 208 132 198 130 168Z', c.dark),
    p('M164 110C152 76 160 42 188 14C190 36 198 44 208 42C214 28 226 20 242 20C234 44 246 76 236 110C222 122 214 120 204 134C196 120 180 122 164 110Z', c.coral),
    face({ x: 202, y: 168, gap: 46, s: 1.3, stern: 1 }, m, c),
  ],
  (c, m) => [
    g('lp-tail', p('M262 338C332 350 366 316 352 272C342 238 364 206 398 206C392 224 402 236 416 242C440 310 388 404 262 384Z', c.body),
      p('M354 254C342 222 366 190 408 184C402 206 414 222 432 230C430 246 426 258 418 268C398 244 374 242 354 254Z', c.coral)),
    // coat
    p('M130 200L40 196L58 222L22 238L62 260L148 290L252 290L338 260L378 238L342 222L360 196L270 200Z', c.coral),
    // legs and torso
    p('M130 222C104 256 112 300 128 322C108 344 98 370 98 388C104 410 172 410 180 388L190 356L210 356L220 388C228 410 296 410 302 388C302 370 292 344 272 322C288 300 296 256 270 222Z', c.body),
    flat('M150 226C138 290 162 326 200 326C238 326 262 290 250 226Z', c.milk), heart(200, 278, 1.45, c.coral),
    // arms
    p('M126 232C78 226 36 262 30 310C24 352 60 376 90 362C114 350 112 326 104 314C112 296 126 288 142 284M274 232C322 226 364 262 370 310C376 352 340 376 310 362C286 350 288 326 296 314C288 296 274 288 258 284', c.body),
    p('M52 360L56 346M74 364L75 350M348 360L344 346M326 364L325 350M122 400L124 388M146 403L147 391M254 403L253 391M278 400L276 388'),
    // mane, ears, head
    p('M200 20L272 16L312 12L306 50L344 64L322 96L350 126L316 144L328 182L290 186L286 222L246 214L200 244L154 214L114 222L110 186L72 182L84 144L50 126L78 96L56 64L94 50L88 12L128 16Z', c.coral),
    g('lp-ears', p('M132 86C92 62 70 18 78 -26C124 -18 160 16 174 60Z', c.dark), p('M268 86C308 62 330 18 322 -26C276 -18 240 16 226 60Z', c.dark),
      flat('M130 52C108 32 98 12 96 -7C122 4 140 24 150 48Z', c.milk), flat('M270 52C292 32 302 12 304 -7C278 4 260 24 250 48Z', c.milk)),
    p('M112 124C108 76 148 50 200 50C252 50 292 76 288 124L304 146L280 152L282 174C262 192 232 200 200 200C168 200 138 192 118 174L120 152L96 146Z', c.body),
    flat('M130 118C128 88 148 74 170 80C192 88 194 126 178 144C158 158 132 148 130 118Z', c.dark),
    p('M162 64C148 24 160 -12 192 -38C194 -14 202 -6 214 -8C222 -22 234 -30 252 -30C242 -4 254 30 238 64C224 78 214 76 204 94C194 76 178 78 162 64Z', c.coral),
    face({ x: 202, y: 122, gap: 46, s: 1.3, stern: 1.5 }, m, c),
  ],
]
const MARKS = [[290, 236], [338, 106], [318, 40], [348, 2]] // where sleep and sweat marks go, clear of the ears

const STYLE = `
.lp{overflow:visible;display:block}
.lp g{transform-box:fill-box}
.lp-all{transform-origin:50% 100%;animation:lp-breathe 2.6s ease-in-out infinite}
.lp-eyes{transform-origin:50% 50%;animation:lp-blink 4.7s infinite}
.lp-tail{transform-origin:0 100%;animation:lp-wag 1.3s ease-in-out infinite}
.lp-ears{transform-origin:50% 100%}
.lp-happy .lp-all{animation:lp-hop .62s cubic-bezier(.3,0,.5,1) infinite}
.lp-happy .lp-tail{animation-duration:.31s}
.lp-tired .lp-all{animation-duration:4.2s}.lp-tired .lp-tail,.lp-sick .lp-tail,.lp-asleep .lp-tail{animation:none;transform:rotate(14deg)}
.lp-tired .lp-ears,.lp-sick .lp-ears,.lp-asleep .lp-ears{transform:scaleY(.86)}
.lp-sick .lp-all{animation:lp-sway 2.4s ease-in-out infinite}
.lp-asleep .lp-all{animation-duration:5s}
.lp-happy .lp-eyes,.lp-sick .lp-eyes,.lp-asleep .lp-eyes{animation:none}
.lp-z{animation:lp-z 3s linear infinite}.lp-z+.lp-z{animation-delay:-1.5s}
.lp-drop{animation:lp-drop 2.2s ease-in infinite}
.lp-flat *{fill:var(--lp-flat,${INK})!important;stroke:var(--lp-flat,${INK})!important}
.lp-still *{animation:none!important}
@keyframes lp-breathe{50%{transform:scale(1.015,.975)}}
@keyframes lp-hop{0%,100%{transform:scale(1.05,.94)}45%{transform:translateY(-20px) scale(.98,1.03)}}
@keyframes lp-sway{0%,100%{transform:rotate(-1.6deg)}50%{transform:rotate(1.6deg)}}
@keyframes lp-blink{0%,94%,100%{transform:none}97%{transform:scaleY(.1)}}
@keyframes lp-wag{50%{transform:rotate(-9deg)}}
@keyframes lp-z{0%{transform:translate(-8px,14px) scale(.6);opacity:0}20%,70%{opacity:1}100%{transform:translate(16px,-26px);opacity:0}}
@keyframes lp-drop{0%,30%{transform:none;opacity:1}90%{transform:translateY(34px);opacity:1}100%{transform:translateY(34px);opacity:0}}
@media(prefers-reduced-motion:reduce){.lp *{animation:none!important}}`

export function drawLumpi({ stage = 0, mood = 'okay', growth = .5, flat: shadow = false, still = false, label } = {}) {
  const c = mood === 'sick' ? SICK : C
  const [mx, my] = MARKS[stage], size = .92 + .14 * Math.max(0, Math.min(1, growth))
  const z = (x, y, w) => g('lp-z', p(`M${x} ${y}h${w}l${-w} ${w}h${w}`))
  const marks = shadow ? '' : mood === 'asleep' ? z(mx, my, 22) + z(mx + 32, my - 34, 28)
    : mood === 'sick' ? g('lp-drop', p(`M${mx + 14} ${my}c-20 26 -12 38 0 38s20 -12 0 -38Z`, '#fff')) : ''
  return `<svg class="lp lp-${mood}${shadow ? ' lp-flat' : ''}${still ? ' lp-still' : ''}" viewBox="-50 -70 500 480" role="img" aria-label="${label ?? `${STAGES[stage].name}, ${mood}`}" xmlns="http://www.w3.org/2000/svg"><style>${STYLE}</style>` +
    `<g stroke="${INK}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">` +
    // growth scales from the feet, so Lumpi gets bigger between evolutions too
    `<g transform="translate(200 405) scale(${size.toFixed(3)}) translate(-200 -405)">${g('lp-all', ...FORMS[stage](c, mood))}${marks}</g></g></svg>`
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
